const read = (options, state, size, push, close) => {
  // Already started
  const data = [];
  // A fixed size is measured in bytes. Keep encoded pieces as buffers so a
  // chunk boundary can fall within a UTF-8 sequence without changing it.
  const fixedBytes = options.fixedSize && !options.objectMode;
  const join = () => (fixedBytes ? Buffer.concat(data) : data.join(""));
  let recordsLength = 0;
  // Get remaining buffer when fixedSize is enable
  if (options.fixedSize) {
    recordsLength = state.fixed_size_buffer.length;
    if (size > 0 && recordsLength > size) {
      const chunk = state.fixed_size_buffer.subarray(0, size);
      state.fixed_size_buffer = state.fixed_size_buffer.subarray(size);
      push(chunk);
      return;
    }
    if (recordsLength !== 0) {
      data.push(state.fixed_size_buffer);
      state.fixed_size_buffer = "";
    }
  }
  // eslint-disable-next-line
  while(true){
    // Exit
    if (
      state.count_created === options.length ||
      (options.end && Date.now() > options.end) ||
      (options.duration && Date.now() > state.start_time + options.duration)
    ) {
      // Flush
      if (data.length) {
        if (options.objectMode) {
          for (const record of data) {
            push(record);
          }
        } else {
          if (options.eof) {
            data.push(fixedBytes ? Buffer.from(options.eof) : options.eof);
          }
          push(join());
        }
        state.end = true;
      } else {
        close();
      }
      return;
    }
    // Create the record
    let record = [];
    let recordLength;
    for (const fn of options.columns) {
      const result = fn({ options: options, state: state });
      const type = typeof result;
      if (result !== null && type !== "string" && type !== "number") {
        close(
          Error(
            [
              "INVALID_VALUE:",
              "values returned by column function must be",
              "a string, a number or null,",
              `got ${JSON.stringify(result)}`,
            ].join(" "),
          ),
        );
        return;
      }
      record.push(result);
    }
    // Obtain record length
    if (options.objectMode) {
      recordLength = 0;
      // recordLength is currently equal to the number of columns
      // This is wrong and shall equal to 1 record only
      for (const column of record) {
        recordLength += column.length;
      }
    } else {
      // Stringify the record
      record =
        (state.count_created === 0 ? "" : options.rowDelimiter) +
        record.join(options.delimiter);
      if (fixedBytes) record = Buffer.from(record);
      recordLength = record.length;
    }
    state.count_created++;
    if (recordsLength + recordLength > size) {
      if (options.objectMode) {
        data.push(record);
        for (const record of data) {
          push(record);
        }
      } else {
        if (options.fixedSize) {
          state.fixed_size_buffer = record.subarray(size - recordsLength);
          data.push(record.subarray(0, size - recordsLength));
        } else {
          data.push(record);
        }
        push(join());
      }
      return;
    }
    recordsLength += recordLength;
    data.push(record);
  }
};

export { read };
