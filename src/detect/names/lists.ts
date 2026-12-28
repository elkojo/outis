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

/** German, Austrian and Swiss first names. Those that are also everyday words with a capital (Mark, Ernst, Rose) are left out. */
export const GERMAN_MALE = words(`
Achim Adam Adrian Alexander Alfons Alfred Alois Andreas Anton Armin Arno Arnold Arthur August Axel Beat Benedikt Benjamin Bernd Bernhard Björn Bruno
Burkhard Carl Carsten Christian Christoph Christof Claus Clemens Cornelius Daniel David Dennis Detlef Dieter Dietmar Dietrich Dirk Dominik Eberhard Eckhard
Edgar Eduard Egon Elias Emil Erhard Erich Erik Erwin Eugen Fabian Felix Ferdinand Fiete Finn Florian Frank Franz Friedhelm Friedrich Fritz Gabriel Georg Gerald
Gerd Gerhard Gernot Gert Gottfried Gregor Günter Günther Gustav Hannes Hans Harald Hartmut Heiko Heiner Heinrich Heinz Helge Helmut Hendrik Henning Henrik
Herbert Hermann Holger Horst Hubert Hugo Ingo Jakob Jan Jannik Jens Joachim Jochen Johann Johannes Jonas Jörg Jörn Josef Julian Jürg Jürgen Justus Kai Karl
Karlheinz Karsten Kevin Klaus Konrad Korbinian Kurt Lars Leon Leonhard Leopold Lorenz Lothar Ludwig Lukas Lutz Magnus Malte Manfred Manuel Marc Marcel Marco
Marcus Markus Martin Marvin Mathias Matthias Max Maximilian Michael Moritz Nico Niklas Nikolaus Nils Norbert Oliver Olaf Oskar Otto Pascal Patrick Paul Peter
Philipp Pius Rainer Ralf Ralph Raphael Reinhard Reinhold Reiner Reto Richard Robert Roger Roland Rolf Roman Rudi Rudolf Rüdiger Ruedi Rupert Samuel Sebastian
Severin Siegfried Silvio Simon Stefan Steffen Stephan Sven Theo Theodor Thomas Thorsten Tim Timo Tobias Tom Torsten Udo Ulf Ulrich Urs Uwe Valentin Viktor
Volker Walter Werner Wilfried Wilhelm Willi Wolfgang Wolfram Xaver
`);
export const GERMAN_FEMALE = words(`
Adelheid Agnes Alexandra Alice Alina Amelie Andrea Angela Angelika Anita Anja Anke Anna Anneliese Annegret Annemarie Annette Antje Antonia Astrid Barbara
Bärbel Beate Beatrice Bettina Bianca Birgit Birgitta Brigitte Britta Carina Carla Carmen Carola Caroline Charlotte Christa Christiane Christina Christine
Claudia Cornelia Dagmar Daniela Doris Dorothea Edeltraud Edith Elfriede Elisabeth Elke Ella Ellen Elsa Emilia Emma Erika Erna Esther Eva Evelyn Franziska
Frauke Frieda Friederike Gabriele Gabi Gerda Gerlinde Gertrud Gisela Greta Gudrun Hanna Hannah Hannelore Hedwig Heide Heidi Heike Helene Helga Henriette
Hildegard Ilse Ina Ines Inge Ingeborg Ingrid Irene Iris Irma Irmgard Isabel Isabella Jana Janina Jasmin Jennifer Jessica Johanna Judith Julia Juliane Jutta
Karin Karla Karolina Katharina Kathrin Katja Katrin Kerstin Kirsten Klara Konstanze Kristin Kristina Laura Lea Lena Leni Leonie Lieselotte Lina Lisa Lotte
Louisa Lucia Luise Luisa Lydia Magdalena Maike Manuela Mareike Margarete Margit Margot Maria Marianne Marie Marina Marion Marlene Marlies Marta Martha Martina
Mathilda Melanie Mia Michaela Mira Miriam Monika Nadine Nadja Natalie Nicole Nina Nora Olga Patricia Paula Petra Pia Regina Regula Renate Rita Roswitha Ruth
Sabine Sabrina Sandra Sara Sarah Selina Sibylle Sigrid Silke Silvia Simone Sofia Sonja Sophia Sophie Stefanie Stephanie Susanne Svenja Sylvia Tanja Tatjana
Teresa Theresa Therese Tina Ulrike Ursula Ute Vanessa Vera Verena Veronika Viktoria Walburga Waltraud Wiebke Yvonne Zoë
`);

/** First names of Spain and Spanish-speaking America. */
export const SPANISH_MALE = words(`
Adolfo Adrián Agustín Aitor Alberto Aldo Alejandro Alexis Alfonso Alfredo Álvaro Andrés Ángel Antonio Armando Arturo Asier Augusto Aurelio Baltasar Bartolomé
Beltrán Benito Benjamín Bernardo Borja Bruno Camilo Carlos Cayetano César Claudio Clemente Cristian Cristián Cristóbal Damián Daniel Darío David Diego Domingo
Edgar Edgardo Eduardo Efraín Elías Emiliano Emilio Enrique Ernesto Esteban Eugenio Eusebio Fabián Facundo Federico Felipe Félix Fermín Fernando Fidel Francisco
Gabriel Gaspar Genaro Gerardo Germán Gilberto Gonzalo Gregorio Guillermo Gustavo Héctor Heriberto Hernán Hernando Hugo Humberto Ignacio Iker Íñigo Isaac Isidro
Ismael Iván Jacinto Jaime Javier Jerónimo Jesús Joaquín Jorge José Juan Julián Julio Lautaro Leandro Leonardo Leonel Lisandro Lorenzo Lucas Luciano Luis Manuel
Marcelo Marcos Mariano Mario Martín Mateo Matías Mauricio Mauro Maximiliano Miguel Moisés Nahuel Néstor Nicolás Norberto Octavio Omar Orlando Óscar Oscar Osvaldo
Pablo Patricio Pedro Rafael Ramiro Ramón Raúl Reinaldo Ricardo Rigoberto Roberto Rodolfo Rodrigo Rogelio Rolando Román Rubén Salvador Samuel Santiago Santos
Sebastián Sergio Silvio Simón Teodoro Tomás Ulises Valentín Vicente Víctor Wilmer Wilson Xavier Xoán
`);
export const SPANISH_FEMALE = words(`
Adela Adriana Agustina Aída Ainhoa Alba Alejandra Alicia Almudena Amalia Amelia Amparo Ana Andrea Ángela Ángeles Antonia Antonella Araceli Aurora Azucena Beatriz
Begoña Belén Berta Blanca Brenda Camila Candela Caridad Carla Carlota Carmen Carolina Catalina Cecilia Celia Clara Claudia Concepción Consuelo Cristina Daniela
Delfina Diana Dolores Dora Edith Elena Elisa Elsa Elvira Emilia Encarnación Esmeralda Esperanza Estela Ester Esther Eugenia Eva Fabiola Fátima Fernanda Flor
Florencia Francisca Gabriela Gimena Gloria Graciela Guadalupe Inés Inmaculada Irene Iris Isabel Itziar Ivonne Jacqueline Jimena Josefa Josefina Juana Julia Juliana
Julieta Laura Leticia Lidia Liliana Lorena Lourdes Lucía Lucrecia Luisa Luz Macarena Magdalena Maite Manuela Marcela Margarita María Mariana Maribel Marina Marisol
Marta Martina Matilde Maura Mercedes Micaela Milagros Mireia Miriam Mónica Montserrat Nadia Natalia Nerea Nieves Noelia Nora Norma Nuria Olga Paloma Patricia Paula
Paulina Paz Pilar Raquel Rebeca Renata Rocío Romina Rosa Rosalía Rosario Roxana Sandra Sara Silvia Sofía Sol Soledad Sonia Susana Tamara Tatiana Teresa Valentina
Valeria Vanesa Verónica Victoria Violeta Virginia Viviana Xiomara Ximena Yolanda Zoe
`);
