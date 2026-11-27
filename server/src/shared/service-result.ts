type UnknownRecord = Record<string, unknown>;

export type ServiceResult<
  Kind extends string,
  Payload extends UnknownRecord = Record<never, never>,
> = { kind: Kind } & Payload;

export type Created<Payload extends UnknownRecord> = ServiceResult<'created', Payload>;
export type Updated<Payload extends UnknownRecord> = ServiceResult<'updated', Payload>;
export type Deleted = ServiceResult<'deleted'>;
export type NotFound = ServiceResult<'not_found'>;
export type Duplicate = ServiceResult<'duplicate'>;
export type Rejected<Payload extends UnknownRecord> = ServiceResult<'rejected', Payload>;
