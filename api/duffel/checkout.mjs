import { randomUUID } from 'node:crypto';

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('origin') !== origin) {
    return reply({ error: 'Open checkout from the Cassini website.' }, 403);
  }

  const type = new URL(request.url).searchParams.get('type');
  if (type !== 'flight' && type !== 'hotel' && type !== 'cloudbeds') {
    return reply({ error: 'Choose a checkout option.' }, 400);
  }

  if (type === 'cloudbeds') {
    if (!process.env.CLOUDBEDS_BOOKING_URL) {
      return reply({ error: 'Cloudbeds needs a property booking link. You can still search hotels with Duffel.' }, 503);
    }
    try {
      const url = new URL(process.env.CLOUDBEDS_BOOKING_URL);
      if (url.origin !== 'https://hotels.cloudbeds.com' || url.username || url.password ||
          !/^\/reservation\/[^/]+\/?$/.test(url.pathname)) {
        throw new Error('Invalid Cloudbeds booking URL');
      }
      return reply({ url: url.href });
    } catch {
      return reply({ error: 'The Cloudbeds booking link needs to be corrected.' }, 503);
    }
  }

  const token = process.env.DUFFEL_ACCESS_TOKEN;
  if (!token?.startsWith('duffel_test_')) {
    return reply({ error: 'Duffel checkout needs a test token on the server.' }, 503);
  }

  try {
    const response = await fetch('https://api.duffel.com/links/sessions', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Duffel-Version': 'v2',
        Authorization: 'Bearer ' + token
      },
      body: JSON.stringify({
        data: {
          reference: randomUUID(),
          success_url: origin + '/?checkout=returned',
          failure_url: origin + '/?checkout=failed',
          abandonment_url: origin + '/?checkout=cancelled',
          primary_color: '#0c594f',
          traveller_currency: 'USD',
          flights: { enabled: type === 'flight' },
          stays: { enabled: type === 'hotel' }
        }
      }),
      signal: AbortSignal.timeout(12000)
    });

    if (!response.ok) {
      console.warn('Duffel Links rejected checkout', response.status);
      return reply({ error: 'Duffel checkout is unavailable. Try again or check that Links is enabled.' }, 502);
    }

    const result = await response.json();
    const url = new URL(result.data?.url);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.duffel.com')) {
      throw new Error('Unexpected checkout URL');
    }
    return reply({ url: url.href });
  } catch {
    return reply({ error: 'Cassini could not open Duffel checkout. Try again shortly.' }, 502);
  }
}
