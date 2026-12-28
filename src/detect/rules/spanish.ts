import { argentineTaxId, chileanId, colombianTaxId, mexicanAccount, spanishCompany, spanishId, spanishInsurance } from '../checks';
import { DATE } from './common';
import { CODE, GUESS, KEYWORD, labelled, pattern, SHAPE, VALID, type Rule } from './rule';

/** Number marker, required after words that are common in running text. */
const NR = '(?= ?(?:[Nn]\\.? ?[ºo°]|[Nn]úm|[Nn]úmero|No\\.|Nro|#|:))';
const CITY = String.raw`\p{Lu}[\p{L}-]+(?:(?: de la| de los| de| del| la| los)? \p{Lu}[\p{L}-]+){0,3}`;
const STREET = 'Calle|C/|C\\.|Avenida|Avda\\.?|Av\\.?|Plaza|Pza\\.?|Plza\\.?|Paseo|Pº|P\\.º|Carrera|Cra\\.?|Kra\\.?|Cr\\.|Camino|Ronda|Travesía|Jirón|Jr\\.|Pasaje|Psje\\.?|Boulevard|Blvd\\.?|Calzada|Carretera|Ctra\\.?|Diagonal|Transversal|Glorieta|Rambla|Autopista|Callejón|Prolongación';
/** Floor, door, flat, district. */
const DETAIL = String.raw`(?:,? (?:(?:piso|planta|puerta|pta\.?|esc\.?|escalera|d(?:e)?pto\.?|departamento|apto\.?|apartamento|apart\.?|of\.?|oficina|int\.?|interior|local|casa|torre|bloque|lote|mz\.?|bajo|\d{1,2}\.?[ºª°])[^,\n]{0,18}|\p{Lu}(?=[,\n])|(?:Col\.|Colonia|Barrio|Urb\.|Urbanización|Alcaldía|Comuna|Distrito) [^,\n]{2,40}))`;

const town: Rule = (text) =>
  [...text.matchAll(new RegExp(String.raw`(?<=^[^\S\n]*(?:(?:(?:Hecho|Firmado|Dado) )?[Ee]n )?)(?!En |Hecho |Firmado |Dado )(${CITY}),? (?:a |el |a los )?(?=${DATE.source})`, 'gmu'))]
    .map((m) => ({ start: m.index, end: m.index + m[1]!.length, category: 'ADDRESS', ...KEYWORD }));

/** Spain and Spanish-speaking America. Used only for Spanish texts, because many keywords mean something else elsewhere. */
export const spanish: Rule[] = [
  // Spain
  pattern('NATIONAL_ID', /(?<![\p{L}\d.-])(?:\d{8}|\d{2}\.\d{3}\.\d{3}|[XYZxyz][ -]?\d{7})[ -]?[A-Za-z](?![\p{L}\d])/gu, (v) => (spanishId(v) ? VALID : null)),
  pattern('TAX_ID', /(?<![\p{L}\d.-])[A-HJNP-SUVW][ -]?\d{7}[ -]?[\dA-J](?![\p{L}\d])/gu, (v) => (spanishCompany(v) ? VALID : null)),
  pattern('INSURANCE_ID', /(?<![\d/.,-])\d{2}[ /-]?\d{7,8}[ /-]?\d{2}(?![\d/-])/gu, (v, { before }) => (spanishInsurance(v) ? (/(?:[Ss]eguridad [Ss]ocial|NASS|NUSS|afiliación)[^\n\d]{0,30}$/u.test(before) ? VALID : GUESS) : null)),
  labelled('INSURANCE_ID', '(?:n(?:úmero|\\.?[ºo°]|úm\\.?) (?:de )?)?(?:la )?seguridad social(?: (?:del?|de la) \\p{L}+)?|(?:número de )?afiliación(?: a la seguridad social)?|NASS|NUSS|NSS', /\d[\d /-]{8,14}\d/u),
  pattern('PARCEL', /(?<![\p{L}\d])\d{7}[A-Z]{2}\d{4}[A-Z]\d{4}[A-Z]{2}(?![\p{L}\d])/gu, () => SHAPE),
  pattern('VEHICLE', /(?<![\p{L}\d-])\d{4}[ -]?[BCDFGHJKLMNPRSTVWXYZ]{3}(?![\p{L}\d-])/gu, (v) => (/ (?:MXN|CLP|KWH)$/.test(v) ? null : GUESS)),

  // America
  pattern('NATIONAL_ID', /(?<![\p{L}\d])[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z\d]\d(?![\p{L}\d])/gu, () => VALID),
  pattern('TAX_ID', /(?<![\p{L}\d])[A-ZÑ&]{3,4}-?\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-?[A-Z\d]{2}[\dA](?![\p{L}\d])/gu, () => SHAPE),
  pattern('NATIONAL_ID', /(?<![\d.-])\d{1,2}\.?\d{3}\.?\d{3}-[\dKk](?![\p{L}\d-])/gu, (v) => (chileanId(v) ? VALID : null)),
  pattern('TAX_ID', /(?<![\d.-])\d{2}-?\d{8}-?\d(?![\d-])/gu, (v) => (argentineTaxId(v) ? (v.includes('-') ? VALID : GUESS) : null)),
  pattern('TAX_ID', /(?<![\d.-])\d{3}\.?\d{3}\.?\d{3} ?- ?\d(?![\d-])/gu, (v) => (colombianTaxId(v) ? VALID : null)),
  pattern('TAX_ID', /(?<![\p{L}\d])[JGVEP]-?\d{8}-\d(?![\d-])/gu, () => SHAPE),
  pattern('ACCOUNT', /(?<!\d)\d{3} ?\d{3} ?\d{11} ?\d(?!\d)/gu, (v) => (mexicanAccount(v) ? SHAPE : null)),

  // Keywords. "DNI" is also Argentine and Peruvian, "RUT" Chilean, Uruguayan and Colombian.
  labelled('NATIONAL_ID', 'D\\.?N\\.?I\\.?|N\\.?I\\.?E\\.?|NIF|N\\.I\\.F\\.?|documento(?: nacional)? de identidad|cédula(?: de (?:ciudadanía|identidad|extranjería))?(?: y electoral)?|C\\.? ?C\\.?(?= ?(?:N|n|\\d))|C\\.? ?I\\.?(?= ?(?:N|n|\\d|V-))|CURP|RUN|RUT|DPI|CUI|carn[ée](?:t)? de (?:identidad|extranjería)', /[VEXYZ]?-?\d[\d. -]{4,}\d(?:-? ?[\dA-Za-z](?![\p{L}\d]))?|[A-Z\d]{13,18}/u),
  labelled('TAX_ID', 'C\\.?I\\.?F\\.?|RFC|R\\.F\\.C\\.?|RUC|R\\.U\\.C\\.?|NIT|N\\.I\\.T\\.?|CUI[TL]|C\\.U\\.I\\.[TL]\\.?|RIF|RTN|NIF-IVA', /(?=[\p{L}\d.-]*\d)[A-ZÑ&\d][A-ZÑ&\d. -]{5,}[A-Z\d](?![\p{L}\d])/u),
  labelled('DOCUMENT_ID', 'pasaporte|permiso de conducir|carn[ée](?:t)? de conducir|licencia de conducir|clave de elector|credencial(?: para votar)?|INE(?= ?(?:n|N|\\d|:))|permiso de residencia', CODE),
  labelled('CUSTOMER_ID', '(?:número|n\\.?[ºo°]|núm\\.?|código) de (?:cliente|emplead[oa]|soci[oa]|paciente|alumn[oa]|abonad[oa]|afiliad[oa]|colegiad[oa]|trabajador[a]?)(?: (?:era|es))?|legajo', CODE),
  labelled('INSURANCE_ID', `póliza(?: de seguro)?${NR}|póliza|siniestro${NR}`, CODE),
  labelled('CONTRACT', `(?:contrato|factura|pedido|presupuesto|albarán|orden de compra|convenio|boleta|acuerdo)(?: \\p{L}+){0,4}?${NR}|(?:número|n\\.?[ºo°]) de (?:contrato|factura|pedido|reserva)`, CODE, (v) => (/^\d$/.test(v) ? null : KEYWORD)),
  labelled('CASE', `(?:expediente|autos|procedimiento|causa|juicio|sumario|rol|radicado|diligencias|carpeta fiscal)(?: \\p{L}+){0,3}?${NR}|(?:expediente|radicado|rol|autos)(?= \\d)`, CODE),
  labelled('PARCEL', 'finca(?: registral)?|parcela|referencia catastral|clave catastral|matrícula inmobiliaria|folio real|cédula catastral', CODE),
  labelled('VEHICLE', 'matrícula|patente|placas?|dominio|bastidor|número de (?:bastidor|chasis|motor)|chasis', /[A-HJ-NPR-Z\d]{17}|(?=[A-Z\d -]*\d)(?=[A-Z\d -]*[A-Z])[A-Z\d]{1,4}(?:[ -]?[A-Z\d]{2,4}){1,3}(?![\p{L}\d])/u),
  labelled('ACCOUNT', 'cuenta(?: (?:bancaria|corriente|de ahorros?))?|CLABE|CBU|CVU|CCI', /[A-Z]{0,2}\d[\d -]{6,}\d/u),
  labelled('PHONE', 'tel(?:éfono|efono|éf|f|fno)?(?: (?:móvil|celular|fijo|de contacto))?|móvil|movil|celular|cel|whatsapp|fax|(?:llam\\p{L}+|contact\\p{L}+|atiende|localizable)(?: \\p{L}+)? (?:al|en el)', /[+(]?\d[\d ()./-]{6,}\d/u),
  pattern('PHONE', /(?<![\p{L}\d.,/-]|\d )[6-9]\d{2}(?: \d{3} \d{3}| \d{2} \d{2} \d{2})(?! ?\d|[.,/-]\d| (?:EUR|euros|€|pesos))/gu, (v) => (v.endsWith('000 000') ? null : GUESS)),

  labelled('BIRTHDATE', 'nacid[oa](?: en [^\\n\\d,]{2,30},?)?(?: el)?(?: día)?|nació(?: en [^\\n\\d,]{2,30},?)?(?: el)?|fecha de nacimiento|F\\. ?(?:de )?Nac', new RegExp(DATE.source, 'u')),
  labelled('SECRET', 'contraseña|clave(?: de acceso| secreta)?|código de acceso', /[^\s,;]*[^\s,;.)]/u, (v, gap) => (/[:=]/.test(gap) || (/\d/.test(v) && /\p{L}/u.test(v)) ? KEYWORD : null)),
  labelled('USERNAME', 'usuari[oa](?: del? \\p{L}+)?|nombre de usuario', /[\p{L}\d][\p{L}\d._@-]*[\p{L}\d]/u, (v, gap) => (/[:=]/.test(gap) || /[\d_.]/.test(v) ? KEYWORD : null)),

  // "Calle de los Olivos 12, 3.º B, 28012 Madrid", "Carrera 15 # 93-47, Bogotá"
  pattern('ADDRESS', new RegExp(String.raw`(?<![\p{L}\d])(?:${STREET})(?: [\p{L}\d.'-]+){0,6}?,? ?(?:(?:n\.? ?[ºo°]|núm\.?|No\.?|#) ?)?\d{1,5}(?: ?[A-Z](?![\p{L}]))?(?: ?- ?\d{1,4})?(?: ?(?:#|No\.|[Nn]\.? ?º) ?\d{1,4} ?[A-Z]?(?: ?- ?\d{1,4})?)?(?![\p{L}\d])${DETAIL}{0,4}(?:,? (?:C\.? ?P\.? ?)?\d{4,5},? ${CITY}|, ${CITY})?`, 'gu'), () => SHAPE),
  pattern('ADDRESS', new RegExp(String.raw`(?<![\p{L}\d.,-]|\d )(?:C\.? ?P\.? ?)?\d{5},? ${CITY}`, 'gu'), () => GUESS),
  town,

  pattern('AUTHORITY', /(?<!\p{L})(?:Juzgados?|Tribunal(?:es)?|Audiencia|Registro|Notaría|Ayuntamiento|Ministerio|Agencia Tributaria|Fiscalía|Corte|Municipalidad|Comisaría|Seguridad Social)(?:(?: (?:de la|de los|de|del|y|e|para la|para el|la|lo|n\.? ?[ºo°] ?\d+))* \p{Lu}\p{L}+)*/gu, () => KEYWORD),
];
