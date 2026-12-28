import { getStartPath } from "@/utils/startTab"

const ALLOWED_DEEPLINKS_SCHEME = new Set<string>([])

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
    const scheme = path.split(":")[0].toLowerCase()
    if (ALLOWED_DEEPLINKS_SCHEME.has(scheme)) return path
    // The initial path is the one the app opens on: the tab chosen in the settings.
    return initial ? getStartPath() : "/"
}
