import type { LanguageCode } from "./languages";

export type LectureLine = {
  en: string;
} & Record<Exclude<LanguageCode, "en">, string>;

/** Title of the sample class used by mock mode, the studio, and the recap page. */
export const SAMPLE_CLASS_TITLE = "How Bees Make Honey";

/** Sample science class used by MOCK mode and by the media server's mock translator. */
export const LECTURE: readonly LectureLine[] = [
  {
    en: "Good morning, everyone.",
    fr: "Bonjour à toutes et à tous.",
    es: "Buenos días a todas y a todos.",
    yo: "Ẹ káàárọ̀, ẹ̀yin ọmọ ilé-ìwé.",
    ha: "Barka da safiya, dalibai.",
    sw: "Habari za asubuhi, wanafunzi.",
  },
  {
    en: "Today we are learning how bees make honey.",
    fr: "Aujourd'hui, nous apprenons comment les abeilles font le miel.",
    es: "Hoy aprendemos cómo las abejas hacen la miel.",
    yo: "Lónìí a ń kọ́ bí àwọn oyin ṣe ń ṣe óyin.",
    ha: "Yau za mu koya yadda ƙudan zuma suke yin zuma.",
    sw: "Leo tunajifunza jinsi nyuki wanavyotengeneza asali.",
  },
  {
    en: "Bees visit flowers and collect a sweet liquid called nectar.",
    fr: "Les abeilles visitent les fleurs et récoltent un liquide sucré appelé nectar.",
    es: "Las abejas visitan las flores y recogen un líquido dulce llamado néctar.",
    yo: "Àwọn oyin ń lọ sí òdòdò, wọ́n sì ń kó omi dídùn tí a ń pè ní néktà.",
    ha: "Ƙudan zuma suna ziyartar furanni suna tara ruwan zaƙi da ake kira nektar.",
    sw: "Nyuki hutembelea maua na kukusanya kimiminika kitamu kinachoitwa nekta.",
  },
  {
    en: "They carry the nectar home to the hive.",
    fr: "Elles rapportent le nectar à la ruche.",
    es: "Llevan el néctar a la colmena.",
    yo: "Wọ́n gbé néktà náà lọ sí ilé oyin.",
    ha: "Suna kai da nektar zuwa gidan zuma.",
    sw: "Wanabeba nekta hadi kwenye mzinga.",
  },
  {
    en: "They fan it with their wings until it becomes thick honey.",
    fr: "Elles l'éventent avec leurs ailes jusqu'à ce qu'il devienne du miel épais.",
    es: "Lo abanican con las alas hasta que se vuelve miel espesa.",
    yo: "Wọ́n ń fé ẹ̀ pẹ̀lú ìyẹ́ wọn títí tí yóò fi di óyin tí ó nipọn.",
    ha: "Suna shakar sa da fiffike har ya yi kauri ya zama zuma.",
    sw: "Wanaupeperusha kwa mbawa zao mpaka unene na kuwa asali.",
  },
  {
    en: "That is why one clear explanation should reach every student, in their own language.",
    fr: "C'est pourquoi une explication claire doit atteindre chaque élève, dans sa propre langue.",
    es: "Por eso una explicación clara debe llegar a cada estudiante, en su propio idioma.",
    yo: "Ìdí nìyí tí àlàyé kan ṣoṣo yẹ kí ó dé gbogbo akẹ́kọ̀ọ́, ní èdè tiwọn.",
    ha: "Shi ya sa ya kamata bayani guda ɗaya ya isa ga kowane ɗalibi, a harshensa.",
    sw: "Ndiyo maana maelezo wazi yanapaswa kumfikia kila mwanafunzi, kwa lugha yake.",
  },
];

export const SAMPLE_QUESTIONS: Record<Exclude<LanguageCode, "en">, { original: string; english: string }> = {
  fr: {
    original: "Pourquoi le miel est-il si sucré ?",
    english: "Why is honey so sweet?",
  },
  es: {
    original: "¿Por qué la miel es tan dulce?",
    english: "Why is honey so sweet?",
  },
  yo: {
    original: "Kí ló ṣe jẹ́ pé óyin dun tó bẹ́ẹ̀?",
    english: "Why is honey so sweet?",
  },
  ha: {
    original: "Me ya sa zuma ya yi zaƙi haka?",
    english: "Why is honey so sweet?",
  },
  sw: {
    original: "Kwa nini asali ni tamu hivyo?",
    english: "Why is honey so sweet?",
  },
};

export const SUMMARIES: Record<LanguageCode, string> = {
  en: "Bees visit flowers and collect nectar. They carry it home and fan it with their wings until it thickens into honey. One clear explanation can reach every student in their own language.",
  fr: "Les abeilles visitent les fleurs et récoltent le nectar. Elles le rapportent à la ruche et l'éventent jusqu'à ce qu'il devienne du miel. Une seule explication peut atteindre chaque élève dans sa langue.",
  es: "Las abejas visitan las flores y recogen el néctar. Lo llevan a la colmena y lo abanican hasta que se vuelve miel. Una sola explicación puede llegar a cada estudiante en su idioma.",
  yo: "Àwọn oyin ń lọ sí òdòdò, wọ́n sì ń kó néktà. Wọ́n gbé e lọ sí ilé, wọ́n sì ń fé ẹ̀ títí tí yóò fi di óyin. Àlàyé kan lè dé ọ̀dọ̀ akẹ́kọ̀ọ́ kọ̀ọ̀kan ní èdè tiwọn.",
  ha: "Ƙudan zuma suna ziyartar furanni suna tara nektar. Suna kai shi gida, suna shakar sa da fiffike har ya zama zuma. Bayani guda ɗaya na iya isa ga kowane ɗalibi a harshensa.",
  sw: "Nyuki hutembelea maua na kukusanya nekta. Wanabeba nyumbani na kuupeperusha kwa mbawa mpaka unakuwa asali. Maelezo moja yanaweza kumfikia kila mwanafunzi kwa lugha yake.",
};

export function normalizeLine(value: string): string {
  return value
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function lookupLectureLine(english: string): LectureLine | undefined {
  const key = normalizeLine(english);
  return LECTURE.find((line) => normalizeLine(line.en) === key);
}
