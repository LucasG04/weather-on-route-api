import mbxClient from '@mapbox/mapbox-sdk';
import mbxGeocoding from '@mapbox/mapbox-sdk/services/geocoding';
import mbxDirections, { DirectionsRequest, DirectionsWaypoint } from '@mapbox/mapbox-sdk/services/directions';
import { Country } from 'country-state-city';

import {
  DirectionRequest,
  DirectionResponse,
  DirectionStep,
  GeoLocation,
  TimedWaypoint,
  WeatherApiResponse as WeatherApiForecastHour,
  WeatherData,
} from './shared/types';
import { formatDistance, formatDuration } from './shared/format';
import { extractWeatherWaypoints } from './shared/extract-waypoints';

const config = {
  MAPBOX_API_KEY: process.env.MAPBOX_API_KEY,
  MAPBOX_API_URL: 'https://api.mapbox.com',

  WEATHER_API_KEY: process.env.WEATHER_API_KEY,
  WEATHER_API_URL: 'http://api.weatherapi.com/v1',

  IPINFO_TW_URL: process.env.IPINFO_TW_URL,
};

const baseClient = mbxClient({ accessToken: config.MAPBOX_API_KEY! });
const geocodingClient = mbxGeocoding(baseClient);
const directionsClient = mbxDirections(baseClient);

const urlWithParams = (url: string, params: Record<string, string | number | undefined>) => {
  let query = Object.keys(params)
    .filter((k) => params[k] !== undefined)
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]!))
    .join('&');

  return `${url}?${query}`;
};

export const getWeather = async (
  lat: string,
  lon: string,
  datetime: Date
): Promise<WeatherData | undefined> => {
  const date = datetime.toISOString().split('T')[0]; // Format: YYYY-MM-DD
  const hour = datetime.getHours(); // Hour from 0 to 23

  const url = urlWithParams(`${config.WEATHER_API_URL}/forecast.json`, {
    key: config.WEATHER_API_KEY,
    q: `${lat},${lon}`,
    dt: date,
    hour: hour,
  });

  try {
    const response = await fetch(url);
    const data = (await response.json()) as any;

    if (!response.ok || data?.error) {
      console.warn(
        `WeatherAPI error (status ${response.status}): ${data?.error?.message ?? 'unknown error'}`
      );
      return undefined;
    }

    // Access the hourly forecast
    const forecastHour: WeatherApiForecastHour | undefined =
      data.forecast?.forecastday?.[0]?.hour?.find((h: WeatherApiForecastHour) =>
        h.time.includes(`${hour}:00`)
      );

    if (!forecastHour) {
      console.error('No forecast data available for the specified hour.');
      return undefined;
    }

    return {
      temperature: forecastHour.temp_c,
      condition: forecastHour.condition,
      time: forecastHour.time,
      date: date,
      hour: hour,
    };
  } catch (error) {
    console.error('Error fetching weather data:', error);
    return undefined;
  }
};

// TODO: Implement in proxy
export const getWeatherForRoute = async (
  steps: DirectionStep[],
  departAt: Date
): Promise<TimedWaypoint[] | undefined> => {
  if (!steps || !departAt) {
    console.error('Geometry and departure time are required for weather data.');
    return undefined;
  }

  return await extractWeatherWaypoints(departAt, steps);
};

export const getDirections = async (
  req: DirectionRequest
): Promise<DirectionResponse | undefined> => {
  const coords: DirectionsWaypoint[] = req.coords.map((coord) => ({
    coordinates: coord as [number, number],
    radius: 'unlimited',
    approach: 'unrestricted',
  }));
  const requestConfig: DirectionsRequest<"polyline6"> = {
    profile: req.mode,
    waypoints: coords,
    alternatives: true,
    geometries: 'polyline6',
    overview: 'full',
    steps: true,
    voiceInstructions: false,
  };

  if (requestConfig.profile === 'driving') {
    requestConfig.departAt = req.departAt;
  }

  try {
    const response = await directionsClient.getDirections(requestConfig).send();
    const routes = response?.body?.routes;
    if (!routes || routes.length === 0) {
      console.error('No route found in the response.');
      return undefined;
    }
    const route = response?.body?.routes?.[0];

    // extract all steps of all legs in first route
    const steps: DirectionStep[] =
      routes[0].legs?.reduce((acc: DirectionStep[], leg: any) => {
        return acc.concat((leg.steps as unknown as DirectionStep[]) || []);
      }, []) || [];

    const timedWaypoints = await extractWeatherWaypoints(
      new Date(req.departAt),
      steps,
      req.estimatedSpeedKmh
    );
    route.legs = [];

    const alternatives = routes.slice(1).map((alt) => {
      const altSteps: DirectionStep[] =
        alt.legs?.reduce((acc: DirectionStep[], leg: any) => {
          return acc.concat((leg.steps as unknown as DirectionStep[]) || []);
        }, []) || [];
      return {
        ...alt,
        steps: altSteps.map((step) => ({
          geometry: step.geometry,
          distance: step.distance,
          duration: step.duration,
        })),
      };
    });

    return {
      ...route,
      depart_at: req.departAt,
      distance_text: formatDistance(route.distance),
      duration_text: formatDuration(route.duration),
      timedWaypoints,
      alternatives,
    };
  } catch (error) {
    console.error('Error fetching directions data:', error);
    return undefined;
  }
};

export const getGeo = async (clientIp: string): Promise<GeoLocation | undefined> => {
  if (!config.IPINFO_TW_URL) return undefined;

  try {
    const response = await fetch(`${config.IPINFO_TW_URL}/json`, {
      headers: { 'X-Real-IP': clientIp },
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return undefined;

    const data = (await response.json()) as { country_code?: string };
    const country = data.country_code ? Country.getCountryByCode(data.country_code) : undefined;
    if (!country) return undefined;

    const lat = parseFloat(country.latitude);
    const lon = parseFloat(country.longitude);
    if (isNaN(lat) || isNaN(lon)) return undefined;

    return { lat, lon };
  } catch (error) {
    console.error('Error fetching geo data:', error);
    return undefined;
  }
};

export const getSearch = async (
  query: string,
  language: 'en' | 'de'
): Promise<any> => {
  if (!query) {
    console.error('Query is required for search.');
    return undefined;
  }

  try {
    const forwardGeocode = await geocodingClient
      .forwardGeocode({
        query: query,
        limit: 5,
        language: [language],
      })
      .send();
    return forwardGeocode?.body?.features;
  } catch (error) {
    console.error('Error fetching search data:', error);
    return undefined;
  }
};
