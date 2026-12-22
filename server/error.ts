export class AppError extends Error {
  status: number
  extra?: Record<string, unknown>

  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.extra = extra
  }

  static badRequest(message: string) {
    return new AppError(400, message)
  }

  static unauthorized(message: string) {
    return new AppError(401, message)
  }

  static forbidden(message: string) {
    return new AppError(403, message)
  }

  static notFound(message: string) {
    return new AppError(404, message)
  }

  static conflict(message: string) {
    return new AppError(409, message)
  }

  static tooManyRequests(message: string) {
    return new AppError(429, message)
  }

  static internal(message = 'Terjadi kesalahan pada server') {
    return new AppError(500, message)
  }
}
