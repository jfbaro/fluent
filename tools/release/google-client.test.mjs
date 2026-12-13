import { describe, expect, it } from 'vitest';
import { googleClient } from './google-client.mjs';

const downloaded = JSON.stringify({ web: { client_id: 'id.apps.googleusercontent.com', client_secret: 'GOCSPX-s' } });

describe('googleClient', () => {
  it('reads the client ID and secret from the JSON file Google Cloud downloads', () => {
    expect(googleClient({ 'google-json': 'client_secret.json' }, {}, () => downloaded)).toEqual({
      id: 'id.apps.googleusercontent.com',
      secret: 'GOCSPX-s'
    });
  });

  it('reads them from environment variables, so nothing is on the command line', () => {
    expect(googleClient({}, { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec' })).toEqual({
      id: 'id',
      secret: 'sec'
    });
  });

  it('still takes the flags, and gives nothing when no client is set', () => {
    expect(googleClient({ 'google-client-id': 'a', 'google-secret': 'b' }, {})).toEqual({ id: 'a', secret: 'b' });
    expect(googleClient({}, {})).toEqual({ id: '', secret: '' });
  });

  it('says what is wrong with a file that is not a client secret', () => {
    expect(() => googleClient({ 'google-json': 'x.json' }, {}, () => '{"web":{}}')).toThrow(
      /client_id and client_secret/
    );
  });
});
