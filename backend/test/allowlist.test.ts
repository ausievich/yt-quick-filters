import { describe, expect, it } from 'vitest';
import { normalizeBaseUrl, parseExtraHosts } from '../src/allowlist';

describe('normalizeBaseUrl', () => {
  it.each([
    ['https://team.youtrack.cloud', 'https://team.youtrack.cloud'],
    ['https://team.youtrack.cloud/', 'https://team.youtrack.cloud'],
    ['https://TEAM.YouTrack.Cloud', 'https://team.youtrack.cloud'],
    ['https://team.myjetbrains.com/youtrack', 'https://team.myjetbrains.com/youtrack'],
    ['https://youtrack.jetbrains.com', 'https://youtrack.jetbrains.com'],
    ['https://team.youtrack.cloud:443', 'https://team.youtrack.cloud'],
    ['https://team.youtrack.cloud/a/../b', 'https://team.youtrack.cloud/b'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeBaseUrl(input)).toBe(expected);
  });

  it.each([
    ['http://team.youtrack.cloud'],
    ['https://youtrack.cloud'],
    ['https://evil.com'],
    ['https://team.youtrack.cloud.evil.com'],
    ['https://evilyoutrack.cloud'],
    ['https://user:pass@team.youtrack.cloud'],
    ['https://team.youtrack.cloud:8443'],
    ['https://team.youtrack.cloud/?a=1'],
    ['https://team.youtrack.cloud/#x'],
    ['https://team.youtrack.cloud/a b'],
    ['https://127.0.0.1'],
    ['https://localhost'],
    ['not a url'],
    [''],
  ])('rejects %s', (input) => {
    expect(normalizeBaseUrl(input)).toBeNull();
  });

  it('accepts configured self-hosted hosts only', () => {
    const extra = parseExtraHosts(' YouTrack.Example.com , ');
    expect(extra).toEqual(['youtrack.example.com']);
    expect(normalizeBaseUrl('https://youtrack.example.com/youtrack', extra)).toBe(
      'https://youtrack.example.com/youtrack',
    );
    expect(normalizeBaseUrl('https://youtrack.example.com')).toBeNull();
    expect(normalizeBaseUrl('https://other.example.com', extra)).toBeNull();
  });
});
