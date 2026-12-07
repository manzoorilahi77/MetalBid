/* ---------------------------------------------------------------------------
   Turns any thrown error into the HTTP answer the API gives (FB-024).

   Rules the caller broke carry their own status and code. A database error is
   never echoed: its code names a key, a column or a table, and "ER_DUP_ENTRY
   ... uq_invoices_number" is a map of the schema. Known constraint failures
   become a 4xx with a stable code; everything else is a generic 500 with the
   request id.
--------------------------------------------------------------------------- */

const SQL_CLIENT_ERRORS = {
  ER_DUP_ENTRY: [409, 'duplicate', 'That record already exists.'],
  ER_NO_REFERENCED_ROW_2: [409, 'invalid_reference', 'That refers to a record that does not exist.'],
  ER_NO_REFERENCED_ROW: [409, 'invalid_reference', 'That refers to a record that does not exist.'],
  ER_ROW_IS_REFERENCED_2: [409, 'in_use', 'That record is in use and cannot be removed.'],
  ER_ROW_IS_REFERENCED: [409, 'in_use', 'That record is in use and cannot be removed.'],
  ER_DATA_TOO_LONG: [400, 'invalid_value', 'A value is too long.'],
  ER_TRUNCATED_WRONG_VALUE: [400, 'invalid_value', 'A value has the wrong format.'],
  ER_TRUNCATED_WRONG_VALUE_FOR_FIELD: [400, 'invalid_value', 'A value has the wrong format.'],
  ER_WARN_DATA_OUT_OF_RANGE: [400, 'invalid_value', 'A number is out of range.'],
  ER_DATA_OUT_OF_RANGE: [400, 'invalid_value', 'A number is out of range.'],
  ER_BAD_NULL_ERROR: [400, 'invalid_value', 'A required value is missing.'],
  ER_NO_DEFAULT_FOR_FIELD: [400, 'invalid_value', 'A required value is missing.'],
  ER_PARSE_ERROR: [400, 'invalid_request', 'The request is malformed.'],
  ER_WRONG_VALUE_COUNT_ON_ROW: [400, 'invalid_request', 'The request is malformed.'],
  ER_CHECK_CONSTRAINT_VIOLATED: [400, 'invalid_value', 'A value is not allowed.'],
}

/** @returns {{ status: number, body: { error: string, message: string } }} */
export function describeError(err, { production = false } = {}) {
  const sql = typeof err?.code === 'string' && err.code.startsWith('ER_')
  if (sql) {
    const known = SQL_CLIENT_ERRORS[err.code]
    if (known) return { status: known[0], body: { error: known[1], message: known[2] } }
    return {
      status: 500,
      body: { error: 'internal_error', message: 'Something went wrong on our side. The request id below identifies it in our logs.' },
    }
  }
  const status = err?.status ?? 500
  return {
    status,
    body: {
      error: err?.code ?? (err?.expected ? 'rejected' : 'internal_error'),
      /* Structured detail for a rule the caller can act on (a bid needing
         confirmation carries the figures to show). Never for a server fault. */
      ...(err?.details && status < 500 ? { details: err.details } : {}),
      message: status >= 500 && production
        ? 'Something went wrong on our side. The request id below identifies it in our logs.'
        : err?.message ?? 'Something went wrong',
    },
  }
}
