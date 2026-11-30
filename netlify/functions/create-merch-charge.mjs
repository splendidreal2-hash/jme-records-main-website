
import { randomUUID } from 'node:crypto';

const PRODUCTS = {
  'god-got-me-cd': ['God Got Me — Physical CD', 200],
  'crushed-my-soul-cd': ['Crushed My Soul — Physical CD', 200],
  'f-d-up-cd': ['F****d Up — Physical CD', 200],
  'poles-cd': ['Poles — Physical CD', 200],
  'vaycay-cd': ['Vaycay — Physical CD', 200],
  'mayor-london-cd': ['Mayor London — Physical CD', 200],
  'cry-cd': ['Cry — Physical CD', 200],
  'genie-cd': ['Genie — Physical CD', 200],
  'homicide-cd': ['Homicide — Physical CD', 200],
  'mens-tee': ["Men's T-shirt", 200],
  'womens-tee': ["Women's Fitted T-shirt", 200],
  'unisex-hoodie': ['Unisex Hoodie', 275],
};

const reply = (statusCode, body) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  },
  body: JSON.stringify(body),
});

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return reply(405, { error: 'Method not allowed. Use POST.' });
  }

  const secret = process.env.NOCTRA_SECRET_KEY;
  if (!secret) {
    return reply(503, { error: 'Merchandise checkout is not activated yet.' });
  }

  let input;
  try {
    input = JSON.parse(event.body || '{}');
  } catch {
    return reply(400, { error: 'Invalid request.' });
  }

  const product = PRODUCTS[input.product_id];
  if (!product) return reply(400, { error: 'Invalid product.' });

  const quantity = Number(input.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5) {
    return reply(400, { error: 'Invalid quantity.' });
  }

  const isClothing = ['mens-tee', 'womens-tee', 'unisex-hoodie'].includes(input.product_id);
  const sizes = ['S', 'M', 'L', 'XL', 'XXL'];
  const colours = ['Black', 'White', 'Grey', 'Cream', 'Red', 'Navy Blue'];

  if (isClothing && (!sizes.includes(input.size) || !colours.includes(input.colour))) {
    return reply(400, { error: 'Choose a valid size and colour.' });
  }

  const amount = product[1] * quantity;
  const orderRef = `JME-MERCH-${randomUUID()}`;
  const description = [
    `${product[0]} x${quantity}`,
    isClothing ? `Size ${input.size}; Colour ${input.colour}` : '',
    'Shipping arranged separately.',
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
        title: product[0],
        description,
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error('Noctra error:', response.status, result);
      return reply(502, { error: 'Noctra could not create checkout.' });
    }

    if (!result.checkout_url || !result.id) {
      return reply(502, { error: 'Incomplete Noctra checkout response.' });
    }

    return reply(200, {
      checkout_url: result.checkout_url,
      charge_id: result.id,
      order_ref: orderRef,
      amount,
    });
  } catch (error) {
    console.error('Checkout error:', error.message);
    return reply(502, { error: 'Unable to reach Noctra.' });
  }
}
