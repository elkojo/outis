// Common first names in the nominative: the calendars and everyday use of both countries, plus common English names.
// They tell gender and base form apart: "Jana Nováka" is Jan, "Jana Nováková" is Jana.
const words = (text: string) => new Set(text.trim().split(/\s+/));

export const MALE = words(`
Adam Adrián Alan Albert Aleš Alexander Alexandr Alfréd Alois Alojz Ambrož Andrej Anton Antonín Arnošt Artur August Augustín
Bedřich Benedikt Beňadik Blahoslav Blažej Bohdan Bohumil Bohumír Bohuslav Bohuš Boris Bořivoj Branislav Bronislav Bruno Břetislav
Ctibor Cyril Čeněk Dalibor Dalimil Daniel Daniš David Denis Dominik Dušan Eduard Emanuel Emil Erik Ervín Evžen Eugen Fedor Ferdinand
Filip František Fridrich Gabriel Gustav Gustáv Hanuš Henrich Herbert Hubert Hugo Hynek Ignác Igor Imrich Ivan Ivo Izidor Jáchym
Jakub Jan Ján Jarmil Jaromír Jaroslav Jeroným Jindřich Jiří Jonáš Jozef Josef Juraj Július Justin Kamil Karel Karol Kazimír Klement
Koloman Konstantin Kristián Kryštof Krištof Kvido Ladislav Leo Leon Leopold Leoš Libor Lubomír Ľubomír Ľuboš Luboš Ľudovít Ludvík Luděk
Lukáš Lumír Marcel Marek Marián Marian Mario Martin Matej Matěj Matouš Matúš Maxim Maxmilián Medard Metod Metoděj Michael Michal
Mikuláš Milan Miloslav Miloš Miroslav Mojmír Norbert Oldřich Oleg Oliver Ondrej Ondřej Oskar Oto Otto Otakar Patrik Pavel Pavol
Peter Petr Prokop Přemysl Radek Radim Radko Radomír Radoslav Radovan Rastislav René Richard Robert Róbert Robin Roland Roman Rostislav
Rudolf Samuel Servác Silvestr Silvester Slavomír Slavoj Stanislav Svatopluk Svatoslav Svetozár Šebastián Šimon Štefan Štěpán
Tadeáš Teodor Tibor Timotej Tobiáš Tomáš Urban Václav Valentín Valdemar Valér Vavřinec Vendelín Viktor Viliam Vilém Vincenc Vincent
Vít Vítězslav Vladan Vladimír Vladislav Vlastimil Vlastislav Vojtech Vojtěch Vratislav Zbyněk Zbyšek Zdeněk Zdenko Zikmund Zoltán
Zoran Žigmund
`);

/** Everyday short forms. Weaker evidence: "Janem" is Jan, not Jano. */
export const MALE_SHORT = words(`
Honza Jirka Tonda Pepa Franta Vašek Mirek Láďa Standa Zdenda Kuba Ondra Míša Péťa Luky Laco Jano Miro Ďuro Jožo
`);

export const FEMALE = words(`
Adéla Adela Adriana Agáta Agnesa Alena Alexandra Alica Alice Alžběta Alžbeta Amália Amálie Anastázie Anastázia Anděla Andrea Aneta
Anežka Anna Antónia Antonie Apolena Aurélia Barbara Barbora Beáta Beata Berta Bianka Blanka Blažena Bohdana Bohumila Bohuslava Božena
Božidara Bronislava Cecília Cecílie Dagmar Dana Daniela Danica Danuša Danuše Darina Denisa Diana Dita Dobromila Dominika Dorota Doubravka
Drahomíra Drahoslava Edita Ela Elena Eleonóra Eliška Ella Ema Emília Emílie Emma Erika Ester Estera Etela Eva Evelína Evženie Eugénia
Františka Gabriela Galina Gertruda Gizela Hana Hedvika Hedviga Helena Hermína Hilda Ida Ilona Ingrid Irena Irma Iva Ivana Iveta Ivona
Izabela Jana Jarmila Jaromíra Jaroslava Jindřiška Jiřina Jitka Johana Jolana Jozefína Josefína Judita Júlia Julie Juliana Justína Justýna
Kamila Karina Karin Karla Karolína Kateřina Katarína Klára Klaudia Klaudie Kornélia Kristína Kristýna Květa Květoslava Květuše Lada
Ladislava Laura Lea Lenka Leona Leontýna Libuše Ľubica Ľubomíra Ľudmila Ludmila Lucia Lucie Lujza Lýdia Lydie Magda Magdaléna Magdalena
Marcela Margaréta Margita Mária Marie Mariana Marianna Marika Markéta Marta Martina Matilda Michaela Milada Milena Miloslava Miluše
Miriam Miroslava Monika Nataša Natália Natálie Naděžda Nela Nella Nikol Nikola Nina Nora Oľga Olga Oldřiška Olívia Otília Otýlie
Patrícia Patricie Paula Pavla Pavlína Perla Petra Petronela Radka Radmila Radoslava Rebeka Regina Regína Renata Renáta Romana Rozália
Rozálie Rút Růžena Ružena Sabina Sabína Sára Simona Slavomíra Sofia Sofie Soňa Sandra Stanislava Stela Stella Sylva Silvia Sylvie
Šárka Šarlota Štefánia Štěpánka Tamara Táňa Taťána Tatiana Tereza Terézia Terezie Uršuľa Václava Valentína Valerie Valéria Vanda Vanesa
Vendula Vendulka Veronika Věra Viera Viktória Viktorie Viola Vladimíra Vladislava Vlasta Xénia Xenie Zdenka Zdeňka Zina Zita Zlata Zlatica
Zora Zuzana Žaneta Žofia Žofie Katka Lída Maruška Zuzka Jarka Bára Míla Terka Kačka Hanka Anička Janka Majka Evka
`);

export const ENGLISH = words(`
Aaron Abigail Adam Alan Alex Alexander Alexandra Alice Amanda Amelia Amy Andrea Andrew Angela Ann Anna Anne Anthony Arthur Ashley Barbara
Benjamin Beth Betty Brandon Brenda Brian Bruce Carl Carlos Carol Caroline Catherine Charles Charlotte Christine Christopher Claire Craig
Cynthia Daniel David Deborah Denise Dennis Diana Diane Donald Donna Dorothy Douglas Edward Elizabeth Emily Emma Eric Ethan Eugene Evelyn
Frances Frank Gary George Gerald Gloria Grace Graham Gregory Hannah Harold Harry Heather Helen Henry Ian Isabella Jack Jacob Jacqueline
James Janet Janice Jason Jean Jeffrey Jennifer Jeremy Jessica Joan Joe John Jonathan Jordan Jose Joseph Joshua Joyce Judith Judy Julia
Julie Justin Karen Katherine Kathleen Keith Kelly Kenneth Kevin Kimberly Kyle Larry Laura Lauren Lawrence Linda Lisa Louis Louise Lucy
Margaret Maria Marie Marilyn Mark Martha Martin Mary Matthew Megan Melissa Michael Michelle Nancy Nathan Nicholas Nicole Nigel Noah
Olivia Oliver Oscar Pamela Patricia Patrick Paul Peter Philip Rachel Ralph Raymond Rebecca Richard Robert Roger Ronald Rosa Rose Roy
Russell Ruth Ryan Samantha Samuel Sandra Sara Sarah Scott Sean Sharon Shirley Simon Sophia Sophie Stephanie Stephen Steven Stuart Susan
Teresa Terry Theresa Thomas Timothy Trevor Tyler Vanessa Victoria Vincent Virginia Walter Wayne William Zachary
`);

/** Frequent surnames in the masculine nominative. Used to spot a surname that stands alone and to choose its base form. */
export const SURNAMES = words(`
Novák Svoboda Novotný Dvořák Černý Procházka Kučera Veselý Horák Němec Pokorný Marek Pospíšil Hájek Král Jelínek Růžička Beneš Fiala
Sedláček Doležal Zeman Kolář Krejčí Navrátil Čermák Urban Vaněk Blažek Kříž Kovář Kratochvíl Bartoš Vlček Polák Musil Kopecký Šimek
Konečný Malý Čech Štěpánek Staněk Holub Jaroš Soukup Šťastný Kadlec Moravec Mareš Sýkora Valenta Vávra Tichý Matoušek Bláha Říha Ševčík
Bureš Hruška Mašek Pavlík Dušek Janda Hrubý Mach Müller Liška Beran Vacek Kašpar Bednář Tůma Šmíd Strnad Zelenka Kubát Machala Vondráček
Horváth Kováč Varga Tóth Nagy Baláž Szabó Molnár Balog Lukáč Kováčik Hudák Gajdoš Mráz Oravec Polák Kráľ Hudec Novotný Šimko Slovák
Kučera Bartoš Danko Sloboda Mihálik Pavlík Beňo Ďurica Krajčír Kollár Rusnák Čonka Klein Švec Babic Hronec Kočiš Kubík Lacko
`);
