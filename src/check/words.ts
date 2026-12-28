import type { TextLanguage } from '../detect/language';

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
článek článok množství množstvo položka celkem spolu quantity item total subtotal ii iii iv vi vii viii ix xi xii
firma firmy firmě firmou firmu bod věc vec den deň dne dňa cena cenu ceny rok úřad úrad soud súd eu čr sr usa sb zb kč czk eur ičo dič dph psč iban
swift bic tel fax gsm web pdf op rz spz ečv vin lv pátek piatok středa středu středy máj jún júl bůh boh vy vás vám váš vaš vaši vaše vaší vašeho vašej pan paní
pán pani ing mgr judr mudr bc phd csc ahoj čech čechy čechách česká české českou český českého českém slovenská slovenskej slovenskú slovenské morava moravě moravy slezsko
google internet microsoft word excel windows facebook server gdpr
party parties term date march april may june july august wales uk us european union god act law court judge ltd limited inc llc plc vat email mail
dear regards sincerely thank thanks mr mrs ms miss dr prof i i'm i'll i'd i've rent deposit fee fees price work goods order no ssn he she his her
hers my our your you they their we it its this these those please if in on at to and the a an for of by with
`.trim().split(/\s+/));
/** Long stems count from the beginning of a word. Short ones only with a usual ending, or "quint" would excuse Quintanar and "weg" Wegner. */
const stems = (list: string, long: number, endings: string) =>
  list.trim().split(/\s+/).map((stem) => (stem.length >= long ? stem : `${stem}(?:${endings})?$`)).join('|');

/** German writes every noun with a capital, so the endings that only nouns have count too. Words that are frequent surnames are left out. */
const GERMAN = new RegExp(
  `^(?:${stems(`
vertrag verträg vermiet miet pächter verpächt käufer verkäufer kunde kundin auftrag arbeitgeb arbeitnehm dienstgeb dienstnehm dienst gesellschaft firma
geschäft wohnung haus gebäude grundstück zimmer schlüssel parkplatz stellplatz garage fahrzeug kennzeichen konto bank betrag zahlung rechnung kaution
kündigung frist monat woche tag jahr stunde datum uhr anfang ende beginn einzug auszug übergab rückgab zustand mangel mängel schaden schäden haftung
gesetz recht paragraph absatz artikel anlage anhang abschnitt satz ziffer punkt nummer unterschrift ort zeuge zeugin partei antrag klage kläger beklagt
gericht anwalt rechtsanw mandant vergleich forderung anspruch ansprüch urteil beschluss verfahren akte unterlage dokument brief nachricht mitteilung
anfrage antwort termin besprechung projekt angebot bestellung lieferung ware preis kosten steuer mehrwert umsatz zins gebühr verzug eigentum besitz
versicherung police abteilung leiter büro telefon handy fax passwort benutzer portal internet adresse straße gemeinde stadt land kanton bezirk
deutsch österreich schweiz europ bund republik januar jänner februar märz april mai juni juli august september oktober november dezember
montag dienstag mittwoch donnerstag freitag samstag sonnabend sonntag herr frau familie damen herren sehr mit freundlich viele beste liebe gruß grüße grüss
person name vorname nachname geburt staatsangehör beruf gehalt lohn urlaub krankheit arbeit personal ausweis reisepass führerschein sozialversich
kinder ehefrau ehemann eltern mutter vater tochter sohn schwester bruder erbe testament notar grundbuch flurstück gemarkung handelsregister
geschäftsführ vorstand prokur aufsicht gründ zweck gegenstand leistung pflicht bedingung bestimmung vereinbarung änderung ergänzung schriftform
zustimmung einwilligung genehmigung verordnung richtlinie verantwort schweige geheim daten information hinweis beispiel fall sache grund folge
weg platz teil seite stelle zeit wert art form zahl höhe größe menge euro franken cent prozent quadratmeter obergeschoss erdgeschoss keller
handwerker reparatur renovier heizung wasser strom nebenkosten betriebskosten hausverwaltung hausordnung buchhalt mitarbeit vorgesetzt kollege firmen
sendung paket empfänger absender betreff bezug anrede kopie original fassung ausfertigung exemplar mal rahmen hand auge kopf frage problem lösung möglichkeit
`, 6, 'e|en|er|ern|ers|erin|erinnen|in|innen|es|n|s|em')})|(?:ung|ungen|heit|keit|schaft|schaften|tion|tionen|nis|nisse|tum|ment|tät|ismus|zeichen|nummer|-?(?:Id)?Nr|zahl|pflicht|pflichten|republik|gang|sitz|dank|fragen|recht|gericht|amt|kosten|geld|schein|vertrag|frist|preis|platz|stelle|dauer|stand|satz|partei|gesetz|buch|raum|zeit|wert|gegenstand)s?$`,
  'iu',
);
const GERMAN_WORDS = new Set(`
der die das den dem des ein eine einer eines einem einen er sie es wir ihr ihre ihrer ihren ihrem ich mein meine unser unsere sein seine zu zum zur im in am an auf aus bei bis
für gegen mit nach ohne über um unter von vom vor während wegen wenn wer wie wird wo zwischen als also alle auch bitte da danke dann dies diese dieser dieses falls hier
menge stück gesamtpreis position name vorname nachname unterschrift artikel
ist jede jeder kein keine nach nicht nur ob oder seit sofern soweit sollte und vielen weitere abs art nr ggf bzw usw gmbh ag kg bgb stgb zpo abgb or zgb hgb dsgvo mwst ust iban bic
direktor direktorin professor doktor präsident präsidentin bürgermeister eu eg brd ddr usa ahv uid fn hrb plz mag dr prof dipl ing sv kfz iv i ii iii v vi
`.trim().split(/\s+/));

const SPANISH = new RegExp(
  `^(?:${stems(`
contrat arrendad arrendat inquilin propietari comprador vendedor prestador cliente proveedor empresa sociedad compañía mercantil trabajador emplead
cláusul primer segund tercer cuart quint sext séptim octav noven décim artícul apartad anexo capítul sección párraf punto factura pedido presupuest
juzgad tribunal audiencia registro ministeri ayuntamient municipalidad fiscal notarí gobierno estado códig reglament decreto constitución derecho civil penal comerci
español españa mexican méxico argentin colombia chile peruan europ unión república reino comunidad provincia ciudad
enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre lunes martes miércoles jueves viernes sábado domingo
señor estimad queri atentament cordial saludo gracias doctor licenciad ingenier abogad procurador testigo demandant demandad representant gerente director
nombre apellid domicilio dirección teléfon correo cédula pasaporte matrícula cuenta banco import precio fianza renta alquiler seguridad social
condicion general particular objeto duración firma fecha lugar parte presente expediente autos sentencia demanda recurso navidad semana santa
`, 7, 'a|o|as|os|s|es|al|ales|e')})`,
  'iu',
);
const SPANISH_WORDS = new Set(`
el la los las un una unos unas lo al del de en y o a con por para sin sobre según entre hasta desde si no se su sus mi mis nuestro nuestra que quien como cuando donde
este esta estos estas ese esa todo toda todos cada otro otra ambos ambas ley iva dni nie nif cif rfc ruc nit rut curp cuit iban clabe ue rgpd boe sl sa sr sra srta d dª dña don doña lic ing dr dra
n nº núm art asimismo además también juez jueza notario notaria secretario secretaria presidente presidenta alcalde alcaldesa profesor profesora cantidad concepto total nombre apellidos firma fecha comitente contratista mañana hoy ayer le les nos yo usted ustedes él ella
`.trim().split(/\s+/));

/** Whether a capitalised word is ordinary in Czech, Slovak or English documents, or in those of the given language. */
export const isCommonCapital = (word: string, language?: TextLanguage) =>
  WORDS.has(word.toLowerCase()) || STEMS.test(word) ||
  (language === 'de' && (GERMAN_WORDS.has(word.toLowerCase()) || GERMAN.test(word))) ||
  (language === 'es' && (SPANISH_WORDS.has(word.toLowerCase()) || SPANISH.test(word)));

/** A keyword after which a value is expected. If nothing behind it is hidden, something may have been missed. */
export const KEYWORDS =
  /(?<![\p{L}\d])(?:bytem|bytom|bydliště|bydlisko|trvalý pobyt|adresa|narozen[aý]?|naroden[aý]?|nar\.|dat(?:um|um) narození|dátum narodenia|r\. ?č\.|rod\. ?č\.|rodné číslo|tel\.|telefon|telefón|mobil|e-?mail|č\. ?ú\.|číslo účtu|IČO|DIČ|datová schránka|číslo OP|občanský průkaz|občiansky preukaz|cestovní pas|řidičský průkaz|vodičský preukaz|jméno|meno|příjmení|priezvisko|heslo|zastoupen[aý]?|zastúpen[aý]?|jednatel(?:em|ka|kou)?|konateľ(?:om|ka|kou)?|svědek|svedok|vyřizuje|vybavuje|geboren(?: am)?|geb\.|Geburtsdatum|wohnhaft(?: in)?|Anschrift|Adresse|Personalausweis|Reisepass|Führerschein|Steuer-ID|Steuernummer|Kontonummer|Kennzeichen|Passwort|Kennwort|vertreten durch|Geschäftsführer(?:in)?|Zeug(?:e|in)|Ansprechpartner(?:in)?|Vorname|Nachname|nacid[oa](?: el)?|domiciliad[oa] en|domicilio(?: en)?|DNI|NIE|NIF|RUT|CURP|RFC|CUIT|cédula|pasaporte|teléfono|celular|móvil|correo(?: electrónico)?|matrícula|contraseña|representad[oa] por|testigo|apellidos|born|date of birth|address|residing at|living at|lives at|passport|phone|mobile|e-?mail|account(?: number| no\.?)|sort code|name|signed by|represented by|witness|attn|contact|password)(?![\p{L}\d])/giu;

export const SENSITIVE = /(?<!\p{L})(?:diagnó|onemocn|ochoren|nemoc|chorob|rakovin|těhot|tehot|invalid|psych|léč|lieč|exekuc|exekúc|insolven|rozvod|rozvedl|opatrovn|výživn|výživné|trestn|odsouzen|odsúden|závisl|diagnos|disease|illness|cancer|pregnan|disabilit|therapy|bankrupt|divorc|custody|convict|addict|krankheit|krebs|schwanger|behinder|therapie|scheidung|sorgerecht|vorstraf|insolvenz|sucht|enfermedad|cáncer|embaraz|discapaci|divorci|custodia|embargo|condenad|adicc)/iu;
