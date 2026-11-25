export class ImageResponse extends Response {
  constructor(element: any, options?: any) {
    const headers = new Headers(options?.headers || {});
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'image/png');
    }
    const dummyPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    super(dummyPng, { status: 200, headers });
  }
}
