import { Wallpaper } from "@/stores/settings/types";

const RADIANCE_COLLECTIONS_API = "https://api.radiancewallpapers.com/v1/collections";
const PAGE_SIZE = 10;

export const RADIANCE_LINK = "https://radiancewallpapers.com/";
export const RADIANCE_ICON: number = require("@/assets/images/wallpapers/radiance.png");

interface RadianceArtist {
  name: string;
}

interface RadianceWallpaper {
  id: string;
  imageURL: string;
  proxyImageURL?: string;
  artists: RadianceArtist[];
}

interface RadianceCollection {
  id: string;
  isExclusive: boolean;
  wallpapers: RadianceWallpaper[];
}

interface RadiancePage {
  metadata: { page: number; per: number; total: number };
  items: RadianceCollection[];
}

export interface RadianceWallpapersPage {
  wallpapers: Wallpaper[];
  hasMore: boolean;
}

const artistNames = (artists: RadianceArtist[]) => artists.map(artist => artist.name).join(", ");

/**
 * Wallpapers of one page of approved Radiance collections, newest first, without the
 * collections Radiance keeps exclusive to its own app.
 */
export async function fetchRadianceWallpapers(page = 1): Promise<RadianceWallpapersPage> {
  const response = await fetch(`${RADIANCE_COLLECTIONS_API}?page=${page}&per=${PAGE_SIZE}&sort=createdAt`);
  if (!response.ok) {
    throw new Error(`Radiance API responded ${response.status}`);
  }

  const { metadata, items }: RadiancePage = await response.json();

  return {
    hasMore: metadata.page * metadata.per < metadata.total,
    wallpapers: items
      .filter(collection => !collection.isExclusive)
      .flatMap(collection => collection.wallpapers)
      .map(wallpaper => ({
        id: `radiance:${wallpaper.id}`,
        url: wallpaper.imageURL,
        thumbnail: wallpaper.proxyImageURL ?? wallpaper.imageURL,
        credit: artistNames(wallpaper.artists),
      })),
  };
}
