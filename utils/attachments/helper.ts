const URLToBase64 = async (url: string): Promise<string> => {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 PRONOTE Mobile APP Version/2.0.11",
    },
  });
  if (!response.ok || response.headers.get("content-type")?.startsWith("text/")) {
    throw new Error(`Not an image (HTTP ${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const binary = Array.from(bytes).map(b => String.fromCharCode(b)).join("");
  return btoa(binary);
};

// The photo is optional: failing to load it must not make the login fail.
export const getProfilePictureBase64 = async (
  picture: { url: string; base64?: string } | null
): Promise<string> => {
  if (!picture) {
    return "";
  }
  return picture.base64 ?? URLToBase64(picture.url).catch(() => "");
};
