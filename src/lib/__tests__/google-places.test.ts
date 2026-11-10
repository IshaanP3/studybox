import { findPlace } from '@/lib/google-places';

function mockFetchResponse(status: number, body: unknown) {
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

describe('findPlace', () => {
  it('returns the matched address and its coordinates', async () => {
    mockFetchResponse(200, {
      places: [
        {
          formattedAddress: '1010 W Green St, Urbana, IL 61801, USA',
          location: { latitude: 40.111, longitude: -88.2218 },
        },
      ],
    });
    await expect(findPlace('1010 W Green St', 'key')).resolves.toEqual({
      formattedAddress: '1010 W Green St, Urbana, IL 61801, USA',
      latitude: 40.111,
      longitude: -88.2218,
    });
  });

  it('explains when Google finds nothing', async () => {
    mockFetchResponse(200, {});
    await expect(findPlace('Nowhere Rd', 'key')).rejects.toThrow(`couldn't find "Nowhere Rd"`);
  });
});
