export interface PinyinReading {
  marked: string;
  plain: string;
  tone: number;
  poly: boolean;
}

export interface PinyinData {
  chars: Record<string, PinyinReading[]>;
}

const pinyinDataPromises = new Map<
  string,
  Promise<PinyinData>
>();

export function loadPinyinData(
  baseUrl: string,
  options: { includeLevel3?: boolean } = {},
): Promise<PinyinData> {
  const path = options.includeLevel3
    ? "data/hanzi_pinyin_tongyong.json"
    : "data/hanzi_pinyin12.json";
  const cacheKey = `${baseUrl}|${path}`;
  const cached = pinyinDataPromises.get(cacheKey);
  if (cached) {
    return cached;
  }
  const promise = fetch(new URL(path, baseUrl))
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`${path}: HTTP ${response.status}`);
      }
      const data = (await response.json()) as PinyinData;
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
      pinyinDataPromises.delete(cacheKey);
      throw error;
    });
  pinyinDataPromises.set(cacheKey, promise);
  return promise;
}

export function normalizePinyinInput(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replaceAll("ü", "v")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC");
}

export function acceptedPinyinFor(
  pinyin: PinyinData | null,
  char: string,
): string[] {
  const readings = pinyin?.chars[char] ?? [];
  return [
    ...new Set(
      readings.map((reading) =>
        normalizePinyinInput(reading.plain),
      ),
    ),
  ];
}

export function displayPinyinFor(
  pinyin: PinyinData | null,
  char: string,
): string {
  const readings = pinyin?.chars[char] ?? [];
  return [
    ...new Set(readings.map((reading) => reading.marked)),
  ].join(" / ");
}
