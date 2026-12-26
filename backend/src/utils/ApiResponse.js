export class ApiResponse {
  constructor(data = {}, message = 'Request completed successfully', meta) {
    this.success = true
    this.message = message
    this.data = data
    if (meta !== undefined) this.meta = meta
  }
}
