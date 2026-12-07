/**
 * 与 go-api AppSigner 对齐的设备侧签名（MD5 小写 hex）。
 */
import { md5 } from './md5';
import { safeEqual } from './util';

const SKEW_SEC = 5 * 60;

export function withinSkew(t: number, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!Number.isFinite(t) || t <= 0) return false;
  return Math.abs(nowSec - t) <= SKEW_SEC;
}

export function appPushSign(
  callbackId: string,
  t: number,
  channel: string,
  price: string,
  nonce: string,
  secret: string
): string {
  return md5(`${callbackId}${t}${channel}${price}${nonce}${secret}`);
}

export function appHeartbeatSign(
  callbackId: string,
  t: number,
  nonce: string,
  secret: string
): string {
  return md5(`${callbackId}${t}${nonce}${secret}`);
}

export function appBindSign(
  callbackId: string,
  t: number,
  nonce: string,
  deviceId: string,
  secret: string
): string {
  return md5(`${callbackId}${t}${nonce}${deviceId}${secret}`);
}

export function verifyHex(expect: string, got: string): boolean {
  if (!got) return false;
  return safeEqual(expect.toLowerCase(), got.trim().toLowerCase());
}
