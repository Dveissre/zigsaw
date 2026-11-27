export interface TraditionalData {
  chars: Record<string, string[]>;
}

const traditionalDataPromises = new Map<
  string,
  Promise<TraditionalData>
>();

export function loadTraditionalData(
  baseUrl: string,
  options: { includeLevel3?: boolean } = {},
): Promise<TraditionalData> {
  const path = options.includeLevel3
    ? "data/tongyong_trad.json"
    : "data/tongyong12_trad.json";
  const cacheKey = `${baseUrl}|${path}`;
  const cached = traditionalDataPromises.get(cacheKey);
  if (cached) {
    return cached;
  }
  const promise = fetch(new URL(path, baseUrl))
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`${path}: HTTP ${response.status}`);
      }
      const data = (await response.json()) as TraditionalData;
      if (
        !data ||
        typeof data.chars !== "object" ||
        data.chars === null
      ) {
        throw new Error(`${path}: invalid document`);
      }
      return data;
    })
    .catch((error: unknown) => {
      traditionalDataPromises.delete(cacheKey);
      throw error;
    });
  traditionalDataPromises.set(cacheKey, promise);
  return promise;
}
