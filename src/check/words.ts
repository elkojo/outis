// Words that are often written with a capital in the middle of a sentence and identify nobody.

/** Matched by their beginning, so that "Smlouvou" and "Zmluvy" are covered. At least five letters, or they excuse names. */
const STEMS = new RegExp(
  `^(?:${`
smlouv smluvn zmluv dohod dodat příloh príloh článk článok odstav odsek kapitol prodávaj predávaj kupuj nájem nájom pronaj prenaj podnáj
zaměstna zamestna objednat objednáv zhotovit dodavat dodávat poskytovat příjem príjem odběrat odberat klient věřitel verite dlužn ručitel
žalob žalov navrhovat odpůrc odporc účastn stran svědk svedk svědek svedok jednatel konatel konateľ zástup společn spoločn
česk slovensk evrop európ praze praha prahy bratislav republik občansk obchodn zákon trestn ústavn minist sbírk zbierk
ponděl pondel úterý stred čtvrt štvrt sobot neděl nedeľ leden únor březen březn duben květen květn červen červn srpen srpn září říjen říjn
listopad prosin január február marec apríl august septemb októb novemb decemb vánoc vianoc velikon veľkon
vážen dobrý dobré děkuj ďakuj pozdrav předmět predmet datum dátum podpis místo miesto výše výška částk
agreement contract compan client customer supplier contractor employe landlord tenant buyer seller vendor service section clause schedule
appendix annex exhibit article paragraph effective monday tuesday wednesday thursday friday saturday sunday januar februar septemb octob
christmas easter english england scotland ireland britain british american europe united kingdom states director manager president chairman
secretary premises property payment confidential information intellectual delivery insurance passport national number notice
`.trim().split(/\s+/).filter((w) => w.length >= 5 || /^(?:leden|únor|září)$/.test(w)).join('|')})`,
  'iu',
);
/** Matched as whole words only. */
const WORDS = new Set(`
firma firmy firmě firmou firmu bod věc vec den deň dne dňa cena cenu ceny rok úřad úrad soud súd eu čr sr usa sb zb kč czk eur ičo dič dph psč iban
swift bic tel fax gsm web pdf op rz spz ečv vin lv pátek piatok středa středu středy máj jún júl bůh boh vy vás vám váš vaš vaši vaše vaší vašeho vašej pan paní
pán pani ing mgr judr mudr bc phd csc ahoj čech čechy čechách česká české českou český českého českém slovenská slovenskej slovenskú slovenské morava moravě moravy slezsko
google internet microsoft word excel windows facebook server gdpr
party parties term date march april may june july august wales uk us european union god act law court judge ltd limited inc llc plc vat email mail
dear regards sincerely thank thanks mr mrs ms miss dr prof i i'm i'll i'd i've rent deposit fee fees price work goods order no ssn he she his her
hers my our your you they their we it its this these those please if in on at to and the a an for of by with
`.trim().split(/\s+/));
/** Whether a capitalised word is ordinary in Czech, Slovak or English documents. */
export const isCommonCapital = (word: string) => WORDS.has(word.toLowerCase()) || STEMS.test(word);

/** A keyword after which a value is expected. If nothing behind it is hidden, something may have been missed. */
export const KEYWORDS =
  /(?<![\p{L}\d])(?:bytem|bytom|bydliště|bydlisko|trvalý pobyt|adresa|narozen[aý]?|naroden[aý]?|nar\.|dat(?:um|um) narození|dátum narodenia|r\. ?č\.|rod\. ?č\.|rodné číslo|tel\.|telefon|telefón|mobil|e-?mail|č\. ?ú\.|číslo účtu|IČO|DIČ|datová schránka|číslo OP|občanský průkaz|občiansky preukaz|cestovní pas|řidičský průkaz|vodičský preukaz|jméno|meno|příjmení|priezvisko|heslo|zastoupen[aý]?|zastúpen[aý]?|jednatel(?:em|ka|kou)?|konateľ(?:om|ka|kou)?|svědek|svedok|vyřizuje|vybavuje|born|date of birth|address|residing at|living at|lives at|passport|phone|mobile|e-?mail|account(?: number| no\.?)|sort code|name|signed by|represented by|witness|attn|contact|password)(?![\p{L}\d])/giu;

export const SENSITIVE = /(?<!\p{L})(?:diagnó|onemocn|ochoren|nemoc|chorob|rakovin|těhot|tehot|invalid|psych|léč|lieč|exekuc|exekúc|insolven|rozvod|rozvedl|opatrovn|výživn|výživné|trestn|odsouzen|odsúden|závisl|diagnos|disease|illness|cancer|pregnan|disabilit|therapy|bankrupt|divorc|custody|convict|addict)/iu;
