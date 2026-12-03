import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCountdown } from './useCountdown.js';

afterEach(() => {
  vi.useRealTimers();
});

function tick(times) {
  for (let i = 0; i < times; i += 1) {
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }
}

describe('useCountdown', () => {
  it('counts down once a second and speaks only at the start, 30, 10 and 0 seconds', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCountdown());
    expect(result.current.seconds).toBe(0);

    act(() => result.current.start(45));
    expect(result.current.seconds).toBe(45);
    expect(result.current.announcement).toBe('You can try again in 45 seconds.');

    tick(5);
    expect(result.current.seconds).toBe(40);
    expect(result.current.announcement).toBe('You can try again in 45 seconds.');

    tick(10);
    expect(result.current.seconds).toBe(30);
    expect(result.current.announcement).toBe('You can try again in 30 seconds.');

    tick(20);
    expect(result.current.seconds).toBe(10);
    expect(result.current.announcement).toBe('You can try again in 10 seconds.');

    tick(10);
    expect(result.current.seconds).toBe(0);
    expect(result.current.announcement).toBe('You can try again now.');
  });

  it('words long waits in minutes and can be started again', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCountdown());

    act(() => result.current.start(120));
    expect(result.current.announcement).toBe('You can try again in 2 minutes.');
    tick(1);
    expect(result.current.seconds).toBe(119);

    act(() => result.current.start(20));
    expect(result.current.seconds).toBe(20);
    expect(result.current.announcement).toBe('You can try again in 20 seconds.');
  });
});