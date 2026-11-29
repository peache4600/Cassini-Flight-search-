import { createHmac, timingSafeEqual } from 'node:crypto';

export async function POST(request) {
  const secret = process.env.DUFFEL_WEBHOOK_SECRET;
  if (!secret) {
    return new Response('Webhook signing secret is missing', { status: 503 });
  }

  const signature = request.headers.get('x-duffel-signature') ?? '';
  const timestamp = signature.match(/(?:^|,)\s*t=(\d+)(?=,|$)/)?.[1];
  const digest = signature.match(/(?:^|,)\s*v1=([a-f\d]{64})(?=,|$)/i)?.[1];
  if (!timestamp || !digest) {
    return new Response('Invalid Duffel signature', { status: 401 });
  }

  const body = Buffer.from(await request.arrayBuffer());
  const expected = createHmac('sha256', secret)
    .update(timestamp + '.')
    .update(body)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(digest, 'hex'))) {
    return new Response('Invalid Duffel signature', { status: 401 });
  }

  let event;
  try {
    event = JSON.parse(body.toString('utf8'));
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  if (event?.type !== 'ping.triggered') {
    return new Response('Webhook event handler is unavailable', { status: 501 });
  }

  return new Response(null, { status: 204 });
}
