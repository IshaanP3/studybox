import type { LatLng } from '@/lib/polyline';

const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';

/** Searches favor places near campus, so "Green St" means the one in Champaign-Urbana. */
const CHAMPAIGN_URBANA = { latitude: 40.1106, longitude: -88.2273 };
const SEARCH_RADIUS_METERS = 8_000;

export type FoundPlace = LatLng & { formattedAddress: string };

type SearchTextResponse = {
  places?: { formattedAddress?: string; location?: { latitude?: number; longitude?: number } }[];
  error?: { message?: string };
};

/** Looks up an address or place name with Google Places and returns the best match. */
export async function findPlace(query: string, apiKey: string): Promise<FoundPlace> {
  const response = await fetch(PLACES_SEARCH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'places.formattedAddress,places.location',
    },
    body: JSON.stringify({
      textQuery: query,
      locationBias: { circle: { center: CHAMPAIGN_URBANA, radius: SEARCH_RADIUS_METERS } },
    }),
  });
  const data = (await response.json().catch(() => ({}))) as SearchTextResponse;
  if (!response.ok) {
    throw new Error(data.error?.message ?? `Google Maps returned status ${response.status}.`);
  }
  const place = data.places?.[0];
  const { latitude, longitude } = place?.location ?? {};
  if (latitude === undefined || longitude === undefined) {
    throw new Error(`Google couldn't find "${query}". Try adding the street number and city.`);
  }
  return { latitude, longitude, formattedAddress: place?.formattedAddress ?? query };
}
