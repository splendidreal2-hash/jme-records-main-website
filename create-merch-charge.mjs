import { randomUUID } from 'node:crypto';

const PRODUCTS = Object.freeze({
  'god-got-me-cd': { title: 'Bam ThaRudeOne (God Got Me) — Physical CD', price: 200 },
  'crushed-my-soul-cd': { title: 'Crushed My Soul — Physical CD', price: 200 },
  'f-d-up-cd': { title: 'F****d Up — Physical CD', price: 200 },
  'poles-cd': { title: 'Poles — Physical CD', price: 200 },
  'vaycay-cd': { title: 'Vaycay — Physical CD', price: 200 },
  'mayor-london-cd': { title: 'Mayor London — Physical CD', price: 200 },
  'cry-cd': { title: 'Cry — Physical CD', price: 200 },
  'genie-cd': { title: 'Genie — Physical CD', price: 200 },
  'homicide-cd': { title: 'Homicide — Physical CD', price: 200 },
  'mens-tee': { title: "Bam Tharudeone Men's T-shirt", price: 200 },
  'womens-tee': { title: "Bam Tharudeone Women's Fitted T-shirt", price: 200 },
  'unisex-hoodie': { title: 'Bam Tharudeone Unisex Hoodie', price: 275 },
});

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  },
  body: JSON.stringify(body),
});

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: { 'Allow': 'POST, OPTIONS' }, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed. Use POST.' });
  }

  const secret = process.env.NOCTRA_SECRET_KEY;
  if (!secret) {
    return json(503, { error: 'Merchandise checkout is not activated yet.' });
  }

  let input;
  try {
    input = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Invalid request body.' });
  }

  const product = PRODUCTS[input.product_id];
  if (!product) return json(400, { error: 'Please choose a valid JME merchandise item.' });

  const quantity = Number(input.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5) {
    return json(400, { error: 'Quantity must be between 1 and 5.' });
  }

  const isClothing = ['mens-tee', 'womens-tee', 'unisex-hoodie'].includes(input.product_id);
  const size = typeof input.size === 'string' ? input.size.trim() : '';
  const colour = typeof input.colour === 'string' ? input.colour.trim() : '';
  const sizes = ['S', 'M', 'L', 'XL', 'XXL'];
  const colours = ['Black', 'White', 'Grey', 'Cream', 'Red', 'Navy Blue'];
  if (isClothing && (!sizes.includes(size) || !colours.includes(colour))) {
    return json(400, { error: 'Choose a valid clothing size and colour.' });
  }

  const amount = Number((product.price * quantity).toFixed(2));
  const orderRef = `JME-MERCH-${randomUUID()}`;
  const itemDescription = [
    `${product.title} x${quantity}`,
    isClothing ? `Size ${size}; Colour ${colour}` : '',
    'Shipping arranged separately after payment confirmation.',
  ].filter(Boolean).join(' | ');

  try {
    const response = await fetch('https://api.noctra.is/v1/charges', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        amount,
        currency: 'USD',
        settlement_asset: process.env.NOCTRA_SETTLEMENT_ASSET || 'USDT_ERC20',
        customer_ref: orderRef,
        title: product.title,
        description: itemDescription,
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = result?.error?.code || result?.error?.type;
      if (response.status === 403 || code === 'account_unactivated') {
        return json(503, { error: 'Noctra account activation is still pending. No payment was taken.' });
      }
      console.error('Noctra merchandise charge error:', response.status, code || 'unknown');
      return json(502, { error: 'Noctra could not create the checkout session. Please try again later.' });
    }

    if (!result.checkout_url || !result.id) {
      console.error('Noctra response missing checkout_url or charge id.');
      return json(502, { error: 'Noctra returned an incomplete checkout response.' });
    }

    return json(200, {
      checkout_url: result.checkout_url,
      charge_id: result.id,
      order_ref: orderRef,
      amount,
      currency: 'USD',
      item: product.title,
      description: itemDescription,
    });
  } catch (error) {
    console.error('Merchandise checkout request failed:', error?.message || 'network error');
    return json(502, { error: 'Unable to reach the payment provider. Please try again.' });
  }
}
