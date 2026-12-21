import { expect, test } from 'vitest';
import { maxPrefixLength, randomPrefix, siteName } from './prefix';

test('siteName drops subdomains and the TLD', () => {
  expect(siteName('checkout.stripe.com')).toBe('stripe');
  expect(siteName('www.github.com')).toBe('github');
  expect(siteName('github.com')).toBe('github');
  expect(siteName('www.bbc.co.uk')).toBe('bbc');
  expect(siteName('shop.example.com.au')).toBe('example');
  expect(siteName('app.simplelogin.io')).toBe('simplelogin');
  expect(siteName('localhost')).toBe('localhost');
  expect(siteName('192.168.1.10')).toBe('');
});

test('maxPrefixLength keeps the local part within 64 and the address within 254', () => {
  expect(maxPrefixLength('@isethi.com')).toBe(64);
  expect(maxPrefixLength('.uzfdv@seth4242.com')).toBe(58);
  expect(maxPrefixLength(`@${'a'.repeat(240)}.com`)).toBe(254 - 245);
});

test('randomPrefix', () => {
  expect(randomPrefix()).toMatch(/^[a-z0-9]{8}$/);
  expect(randomPrefix(3)).toHaveLength(3);
});
