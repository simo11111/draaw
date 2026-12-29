import { describe, expect, it } from 'vitest';
import {
  QUEUE_CAP,
  QUEUE_TTL_MS,
  enqueueQueued,
  freshQueued,
  reconnectDelay,
  type QueuedMessage,
} from './wsClient';

const item = (kind: QueuedMessage['kind'], at = 0, text: string = kind): QueuedMessage => ({ text, at, kind });

describe('MD-12 reconnect backoff', () => {
  it('grows exponentially with jitter and caps at 15s', () => {
    expect(reconnectDelay(1, () => 1)).toBe(1000);
    expect(reconnectDelay(2, () => 1)).toBe(2000);
    expect(reconnectDelay(3, () => 0)).toBe(2000); // jitter floor = half
    expect(reconnectDelay(20, () => 1)).toBe(15_000);
    expect(reconnectDelay(20, () => 0)).toBe(7500);
  });
});

describe('MD-12 outbound queue expiry and protection', () => {
  it('drops stale actions instead of replaying them into a later turn', () => {
    const queue = [item('other', 0, 'old'), item('other', 5000, 'newer')];
    expect(freshQueued(queue, QUEUE_TTL_MS + 1).map((entry) => entry.text)).toEqual(['newer']);
    const next = enqueueQueued(queue, item('other', QUEUE_TTL_MS + 1, 'fresh'));
    expect(next.map((entry) => entry.text)).toEqual(['newer', 'fresh']);
  });

  it('at the cap drops expendable chat/guess before a stroke start', () => {
    let queue: QueuedMessage[] = [item('stroke-start', 0, 'start')];
    for (let i = 0; i < QUEUE_CAP; i += 1) queue = enqueueQueued(queue, item('expendable', 0, `chat-${i}`));
    expect(queue).toHaveLength(QUEUE_CAP);
    expect(queue[0].text).toBe('start');
    queue = enqueueQueued(queue, item('other', 0, 'settings'));
    expect(queue[0].text).toBe('start');
    expect(queue.some((entry) => entry.text === 'settings')).toBe(true);
  });
});
