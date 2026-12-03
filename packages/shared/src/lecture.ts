import type { LanguageCode } from "./languages";

export type LectureLine = {
  en: string;
} & Record<Exclude<LanguageCode, "en">, string>;

/** Sample biology class used by MOCK mode and by the media server's mock translator. */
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
    en: "Today we are learning how a vaccine teaches the immune system to recognize a virus.",
    fr: "Aujourd'hui, nous apprenons comment un vaccin apprend au système immunitaire à reconnaître un virus.",
    es: "Hoy aprendemos cómo una vacuna enseña al sistema inmunitario a reconocer un virus.",
    yo: "Lónìí a ń kọ́ bí àjẹsára ṣe ń kọ́ ara láti mọ fáírọ́ọ̀sì.",
    ha: "Yau za mu koya yadda rigakafi ke koya wa garkuwar jiki ta gane ƙwayar cuta.",
    sw: "Leo tunajifunza jinsi chanjo inavyofundisha kinga ya mwili kutambua virusi.",
  },
  {
    en: "The vaccine shows the body a harmless piece of the virus.",
    fr: "Le vaccin montre au corps un fragment inoffensif du virus.",
    es: "La vacuna muestra al cuerpo un fragmento inofensivo del virus.",
    yo: "Àjẹsára ń fi ẹ̀yà fáírọ́ọ̀sì tí kò lè fa àìsàn hàn sí ara.",
    ha: "Rigakafin yana nuna wa jiki wani ɓangare na ƙwayar da ba ya da lahani.",
    sw: "Chanjo inaonyesha mwili kipande kisicho na madhara cha virusi.",
  },
  {
    en: "Your immune system practices on that piece, and remembers it.",
    fr: "Votre système immunitaire s'entraîne sur ce fragment, et il s'en souvient.",
    es: "Tu sistema inmunitario practica con ese fragmento y lo recuerda.",
    yo: "Ètò ààbò ara ń ṣe ìdánwò lórí ẹ̀yà yẹn, ó sì rántí rẹ̀.",
    ha: "Garkuwar jiki tana aiki a kan wannan ɓangare, kuma tana tuna da shi.",
    sw: "Kinga ya mwili inafanya mazoezi juu ya kipande hicho, na inakikumbuka.",
  },
  {
    en: "Later, if the real virus arrives, your body already knows how to respond.",
    fr: "Plus tard, si le vrai virus arrive, votre corps sait déjà comment répondre.",
    es: "Más tarde, si llega el virus real, tu cuerpo ya sabe cómo responder.",
    yo: "Tí fáírọ́ọ̀sì gidi bá dé lẹ́yìn náà, ara ti mọ bí ó ṣe ń dáhùn.",
    ha: "Daga baya, idan ƙwayar ta zo da gaske, jiki ya riga ya san yadda zai mayar da martani.",
    sw: "Baadaye, virusi halisi kikifika, mwili tayari unajua jinsi ya kujibu.",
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
    original: "Est-ce que le vaccin peut rendre malade ?",
    english: "Can the vaccine make you sick?",
  },
  es: {
    original: "¿La vacuna puede enfermarme?",
    english: "Can the vaccine make me sick?",
  },
  yo: {
    original: "Ṣé àjẹsára lè mú kí ènìyàn ṣàìsàn?",
    english: "Can the vaccine make a person sick?",
  },
  ha: {
    original: "Shin rigakafi na iya sa mutum ya yi rashin lafiya?",
    english: "Can the vaccine make a person unwell?",
  },
  sw: {
    original: "Je, chanjo inaweza kumfanya mtu awe mgonjwa?",
    english: "Can the vaccine make a person sick?",
  },
};

export const SUMMARIES: Record<LanguageCode, string> = {
  en: "A vaccine shows the body a harmless piece of a virus. The immune system practices on it and remembers. Later, the body already knows how to respond. One explanation can reach every student in their own language.",
  fr: "Un vaccin montre au corps un fragment inoffensif d'un virus. Le système immunitaire s'entraîne et s'en souvient. Plus tard, le corps sait déjà répondre. Une seule explication peut atteindre chaque élève dans sa langue.",
  es: "Una vacuna muestra al cuerpo un fragmento inofensivo de un virus. El sistema inmunitario practica y lo recuerda. Después, el cuerpo ya sabe responder. Una sola explicación puede llegar a cada estudiante en su idioma.",
  yo: "Àjẹsára ń fi ẹ̀yà fáírọ́ọ̀sì tí kò lè fa àìsàn hàn sí ara. Ètò ààbò ara ń ṣe ìdánwò, ó sì rántí. Lẹ́yìn náà, ara ti mọ bí ó ṣe ń dáhùn. Àlàyé kan lè dé ọ̀dọ̀ akẹ́kọ̀ọ́ kọ̀ọ̀kan ní èdè tiwọn.",
  ha: "Rigakafi yana nuna wa jiki wani ɓangare na ƙwayar cuta mara lahani. Garkuwar jiki tana aiki kuma tana tuna. Daga baya jiki ya san yadda zai mayar da martani. Bayani guda ɗaya na iya isa ga kowane ɗalibi a harshensa.",
  sw: "Chanjo inaonyesha mwili kipande kisicho na madhara cha virusi. Kinga inafanya mazoezi na inakikumbuka. Baadaye mwili tayari unajua kujibu. Maelezo moja yanaweza kumfikia kila mwanafunzi kwa lugha yake.",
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
