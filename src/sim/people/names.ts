/**
 * Names by loose cultural tradition, with the span of looks (indices into config.APPEARANCE) usually seen with them.
 * First names are unique across the whole file per sex, so a hold rarely needs surnames to tell people apart.
 */
export interface Tradition { female: string[]; male: string[]; last: string[]; skin: number[]; hair: number[] }

const list = (names: string) => names.split(' ');

export const TRADITIONS: Tradition[] = [
  { // Nordic
    female: list('Astrid Solveig Ingrid Freja Runa Sigrid Maren Tuva'), male: list('Leif Torsten Anders Eskil Halvard Sindre Magnus Joren'),
    last: list('Lindqvist Haugen Solberg Dahl Nygaard Eklund Bakken Strand'), skin: [0, 0, 1], hair: [2, 3, 4, 4],
  },
  { // West African
    female: list('Adaeze Ngozi Folake Ama Abena Chiamaka Yewande Efua'), male: list('Kwame Chidi Tunde Kofi Emeka Babajide Obinna Yaw'),
    last: list('Okafor Mensah Adeyemi Owusu Balogun Eze Asante Nwosu'), skin: [4, 5, 5], hair: [0, 0, 1],
  },
  { // East African
    female: list('Makena Wanjiru Selam Hiwot Achieng Zawadi Nyokabi Amina'), male: list('Kamau Dawit Otieno Juma Tesfaye Baraka Kiprop Yonas'),
    last: list('Kimani Bekele Odhiambo Mwangi Tadesse Cheruiyot Haile Njoroge'), skin: [3, 4, 5], hair: [0, 0, 1],
  },
  { // South Asian
    female: list('Priya Anjali Meera Kavita Lakshmi Farida Nandini Ishani'), male: list('Arjun Vikram Ravi Imran Sanjay Dev Harish Kiran'),
    last: list('Sharma Patel Banerjee Iyer Rahman Nair Chowdhury Gill'), skin: [2, 3, 4], hair: [0, 0, 1],
  },
  { // Chinese
    female: list('Meilin Xiulan Jia Yuhan Lihua Qing Ruolan Shuyi'), male: list('Wei Jianyu Haoran Zihan Bolin Minghao Guowei Cheng'),
    last: list('Chen Zhao Huang Liang Wu Xu Deng Fang'), skin: [0, 1, 1, 2], hair: [0, 0, 1],
  },
  { // Japanese
    female: list('Haruka Emiko Sakura Naoko Yui Chiyo Michiko Aiko'), male: list('Kenji Haruto Takumi Daichi Shiro Ryota Isamu Kazuo'),
    last: list('Tanaka Mori Fujimoto Ishikawa Hayashi Okada Sato Kuroda'), skin: [0, 1, 1], hair: [0, 0, 1],
  },
  { // Korean and Vietnamese
    female: list('Soyeon Jiwoo Minseo Linh Thuy Hana Eunji Trang'), male: list('Minjun Hyunwoo Duc Seojun Quang Taeyang Bao Jihoon'),
    last: list('Park Nguyen Choi Tran Kang Pham Seo Vo'), skin: [0, 1, 1, 2], hair: [0, 0, 1],
  },
  { // Arabic and Persian
    female: list('Layla Samira Noor Shirin Yasmin Zahra Rania Parisa'), male: list('Omar Tariq Karim Dariush Yusuf Hassan Farhad Bilal'),
    last: list('Haddad Mansour Rahimi Khoury Farouk Tehrani Nasser Saleh'), skin: [1, 2, 3], hair: [0, 0, 1, 2],
  },
  { // Slavic
    female: list('Daria Oksana Milena Zofia Katya Ludmila Vesna Halina'), male: list('Tomasz Bogdan Mikhail Pavel Dragan Zoran Casimir Yuri'),
    last: list('Kowalski Petrenko Novak Volkov Marek Horvat Zielinski Sokolov'), skin: [0, 0, 1], hair: [1, 2, 3, 4],
  },
  { // Iberian and Latin American
    female: list('Ines Lucia Marisol Paloma Ximena Beatriz Rosario Catalina'), male: list('Mateo Joaquin Diego Rafael Emilio Thiago Alonso Esteban'),
    last: list('Fuentes Moreira Salazar Ortega Quiroga Carvalho Ibarra Montoya'), skin: [1, 2, 2, 3], hair: [0, 1, 1, 2],
  },
  { // British and Irish
    female: list('Maeve Harriet Imogen Nora Bronwen Edith Orla Winifred'), male: list('Callum Rhys Alfie Declan Angus Desmond Fergus Hugh'),
    last: list('Gallagher Pritchard Ashworth Mackenzie Doyle Fairweather Llewellyn Barrow'), skin: [0, 0, 1], hair: [1, 2, 3, 4],
  },
  { // French, Italian and Greek
    female: list('Odette Chiara Eleni Margaux Fiorella Despina Celeste Ottavia'), male: list('Luca Bastien Nikos Matteo Etienne Stavros Corentin Aurelio'),
    last: list('Moreau Ferrante Pappas Lefebvre Rinaldi Stathakis Girard Conti'), skin: [0, 1, 1, 2], hair: [0, 1, 1, 2],
  },
  { // Polynesian and Maori
    female: list('Aroha Leilani Moana Sina Hinemoa Kalani Marama Tavita'), male: list('Tane Koa Rangi Sione Wiremu Keoni Manu Tama'),
    last: list('Tamatea Kealoha Ngata Fonoti Parata Kahale Leota Rewi'), skin: [2, 3, 3], hair: [0, 0, 1],
  },
  { // Inuit and Sami
    female: list('Nivi Aputsiaq Sikuliaq Ailo Paninnguaq Inunnguaq Ravdna Elle'), male: list('Nanuq Malik Aslak Minik Taqqiq Heaika Inuk Jovnna'),
    last: list('Kleist Petersen Sara Kunuk Utsi Olsen Angutimarik Eira'), skin: [1, 1, 2], hair: [0, 0, 1],
  },
  { // Turkish and Central Asian
    female: list('Aylin Defne Gulnara Saltanat Elif Zeynep Aigerim Nilufar'), male: list('Emre Timur Aybek Kerem Ruslan Daniyar Baris Ulan'),
    last: list('Yilmaz Aliyev Demir Nazarov Kaya Bekov Arslan Iskakov'), skin: [0, 1, 2], hair: [0, 1, 1, 2],
  },
];
