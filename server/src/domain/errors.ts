// Hệ thống lớp lỗi chuẩn của tầng Domain / Application để ánh xạ HTTP status nhất quán.

export class OpsError extends Error {}

export class BadRequestError extends Error {}

export class AuthError extends Error {
  constructor(
    public status: 401 | 403 | 400 | 404 | 409 | 429,
    message: string,
  ) {
    super(message);
  }
}

export class RecorderError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
