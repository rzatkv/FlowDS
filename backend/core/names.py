"""Customer name normalisation: English (Latin) spelling, capitalised.

Customer names are stored in English everywhere (panel, reports, the
%customername% shell variable). A name typed in Persian is transliterated
to its conventional Latin spelling (رضا کریمی -> Reza Karimi) and every
word is capitalised (first name and surname alike).

Persian script omits short vowels, so a plain letter-by-letter mapping
gives unreadable results (Rza Krymy). Common Iranian first names and
surname stems therefore come from the dictionary below; anything else
falls back to a rule-based transliteration with vowel insertion.
"""
import re
import unicodedata

# Common first names / surname stems with their conventional Latin spelling.
_NAMES = {
    # male first names
    "رضا": "Reza", "محمد": "Mohammad", "علی": "Ali", "حسین": "Hossein",
    "حسن": "Hassan", "مهدی": "Mahdi", "احمد": "Ahmad", "محمود": "Mahmoud",
    "ابراهیم": "Ebrahim", "اسماعیل": "Esmaeil", "یوسف": "Yousef",
    "موسی": "Mousa", "عیسی": "Isa", "جواد": "Javad", "کاظم": "Kazem",
    "صادق": "Sadegh", "باقر": "Bagher", "جعفر": "Jafar", "اکبر": "Akbar",
    "اصغر": "Asghar", "عباس": "Abbas", "قاسم": "Ghasem", "هاشم": "Hashem",
    "مصطفی": "Mostafa", "مرتضی": "Morteza", "مجتبی": "Mojtaba",
    "هادی": "Hadi", "عبدالله": "Abdollah", "حبیب": "Habib", "رحیم": "Rahim",
    "کریم": "Karim", "عظیم": "Azim", "سلیم": "Salim", "حکیم": "Hakim",
    "ناصر": "Naser", "منصور": "Mansour", "محسن": "Mohsen", "احسان": "Ehsan",
    "ایمان": "Iman", "پیمان": "Peyman", "کیوان": "Keyvan", "مهران": "Mehran",
    "بهنام": "Behnam", "شهرام": "Shahram", "پدرام": "Pedram",
    "بهزاد": "Behzad", "فرزاد": "Farzad", "مهرداد": "Mehrdad",
    "میلاد": "Milad", "فرشاد": "Farshad", "سجاد": "Sajjad", "پویا": "Pouya",
    "رایان": "Rayan", "سامان": "Saman", "کامران": "Kamran",
    "عمران": "Omran", "ارسلان": "Arsalan", "اردلان": "Ardalan",
    "اشکان": "Ashkan", "اردوان": "Ardavan", "کیارش": "Kiarash",
    "سیامک": "Siamak", "بابک": "Babak", "فرامرز": "Faramarz",
    "پرویز": "Parviz", "خسرو": "Khosrow", "شاهرخ": "Shahrokh",
    "فرخ": "Farrokh", "بهروز": "Behrouz", "پیروز": "Pirouz",
    "نوروز": "Nowruz", "سیروس": "Sirous", "داریوش": "Dariush",
    "هوشنگ": "Houshang", "منوچهر": "Manouchehr", "فریدون": "Fereydoun",
    "ایرج": "Iraj", "تورج": "Touraj", "نادر": "Nader", "قادر": "Ghader",
    "طاهر": "Taher", "عادل": "Adel", "فاضل": "Fazel", "کامل": "Kamel",
    "جلیل": "Jalil", "خلیل": "Khalil", "اسحاق": "Eshagh",
    "یعقوب": "Yaghoub", "ایوب": "Ayoub", "داوود": "Davoud",
    "سلیمان": "Soleyman", "یونس": "Younes", "الیاس": "Elyas",
    "زکریا": "Zakaria", "یحیی": "Yahya", "هارون": "Haroun",
    "لقمان": "Loghman", "سلمان": "Salman", "عثمان": "Osman", "عمر": "Omar",
    "حمزه": "Hamzeh", "سعد": "Saad", "خالد": "Khaled", "عرفان": "Erfan",
    "امیر": "Amir", "سعید": "Saeed", "وحید": "Vahid", "حمید": "Hamid",
    "مجید": "Majid", "فرهاد": "Farhad", "بهرام": "Bahram",
    "کوروش": "Kourosh", "آرش": "Arash", "سیاوش": "Siavash",
    "پارسا": "Parsa", "نیما": "Nima", "سینا": "Sina", "کیان": "Kian",
    "آریا": "Aria", "مازیار": "Maziar", "شهریار": "Shahriar",
    "بختیار": "Bakhtiar", "اسفندیار": "Esfandiar", "رستم": "Rostam",
    "سهراب": "Sohrab", "تهمتن": "Tahamtan", "زال": "Zal", "سام": "Sam",
    "نریمان": "Nariman", "فرید": "Farid", "سعیدرضا": "Saeedreza",
    "علیرضا": "Alireza", "محمدرضا": "Mohammadreza",
    "غلامرضا": "Gholamreza", "حمیدرضا": "Hamidreza",
    "احمدرضا": "Ahmadreza", "محمدعلی": "Mohammadali",
    "علی‌اکبر": "Aliakbar", "محمدحسین": "Mohammadhossein",
    "امیرعلی": "Amirali", "امیرحسین": "Amirhossein",
    "محمدامین": "Mohammadamin", "ابوالفضل": "Abolfazl",
    "ابوالقاسم": "Abolghasem", "ابوالحسن": "Abolhassan",
    "ذوالفقار": "Zolfaghar", "نورالدین": "Noureddin",
    "جلال‌الدین": "Jalaleddin", "کمال‌الدین": "Kamaleddin",
    "جمال‌الدین": "Jamaleddin", "علاءالدین": "Alaeddin",
    "حسام‌الدین": "Hesameddin", "شهاب‌الدین": "Shahabeddin",
    "صدرالدین": "Sadreddin", "فخرالدین": "Fakhreddin",
    "نصرالله": "Nasrollah", "فتح‌الله": "Fathollah",
    "حبیب‌الله": "Habibollah", "رحمت‌الله": "Rahmatollah",
    "قدرت‌الله": "Ghodratollah", "عزت‌الله": "Ezzatollah",
    "نعمت‌الله": "Nematollah", "عنایت‌الله": "Enayatollah",
    "شکرالله": "Shokrollah", "فضل‌الله": "Fazlollah",
    "روح‌الله": "Rouhollah", "نورالله": "Nourollah",
    "امین": "Amin", "امین‌الله": "Aminollah", "یاسر": "Yaser",
    "نیما": "Nima", "بردیا": "Bardia", "رادین": "Radin", "ماهان": "Mahan",
    "رهام": "Raham", "آبتین": "Abtin", "ارمیا": "Armia", "طاها": "Taha",
    "یاسین": "Yasin", "پارسا": "Parsa", "کیان": "Kian", "آراد": "Arad",
    "راستین": "Rastin", "نیکان": "Nikan", "سامان": "Saman",
    "شایان": "Shayan", "رایان": "Rayan", "آریان": "Arian",
    "دانیال": "Danial", "دانیل": "Daniel", "آرمین": "Armin",
    "آرتین": "Artin", "آرشام": "Arsham", "آرشا": "Arsha",
    "کسری": "Kasra", "مانی": "Mani", "مزدک": "Mazdak", "بهمن": "Bahman",
    "اسفند": "Esfand", "آذر": "Azar", "دی": "Dey", "مهر": "Mehr",
    "شهریور": "Shahrivar", "خرداد": "Khordad", "تیر": "Tir",
    "مرداد": "Mordad", "فروردین": "Farvardin", "اردیبهشت": "Ordibehesht",
    "بهار": "Bahar", "تابستان": "Tabestan", "پاییز": "Paeez",
    "زمستان": "Zemestan", "سروش": "Soroush", "داریوش": "Dariush",
    "انوش": "Anoush", "کوروش": "Kourosh", "خشایار": "Khashayar",
    "اردشیر": "Ardeshir", "شاپور": "Shapour", "بهرام": "Bahram",
    "یزدگرد": "Yazdgerd", "خسرو": "Khosrow", "پرویز": "Parviz",
    "قباذ": "Ghobad", "انوشیروان": "Anoushirvan", "هرمز": "Hormoz",
    "نرسی": "Narsi", "بهرام": "Bahram", "پیروز": "Pirouz",
    "بلاش": "Balash", "قباد": "Ghobad", "جاماسب": "Jamasb",
    "زریر": "Zarir", "گشتاسب": "Goshtasb", "لهراسب": "Lohrasb",
    "کیکاووس": "Keykavous", "کیخسرو": "Keykhosrow", "کیقباد": "Keyghobad",
    "افراسیاب": "Afrasiab", "پشنگ": "Pashang", "تور": "Tour",
    "سلم": "Salm", "ایرج": "Iraj", "منوچهر": "Manouchehr",
    "نوذر": "Nozar", "زاب": "Zab", "گرشاسب": "Garshasb",
    # female first names
    "مریم": "Maryam", "فاطمه": "Fatemeh", "زهرا": "Zahra",
    "خدیجه": "Khadijeh", "سارا": "Sara", "نگار": "Negar",
    "فرناز": "Farnaz", "آناهیتا": "Anahita", "رها": "Raha",
    "یلدا": "Yalda", "شبنم": "Shabnam", "الهام": "Elham",
    "نسرین": "Nasrin", "پروین": "Parvin", "شیرین": "Shirin",
    "لیلا": "Leila", "مهسا": "Mahsa", "سحر": "Sahar", "ندا": "Neda",
    "هانیه": "Hanieh", "حدیث": "Hadis", "کوثر": "Kowsar",
    "مبینا": "Mobina", "زینب": "Zeynab", "رقیه": "Roghayeh",
    "سکینه": "Sakineh", "معصومه": "Masoumeh", "بتول": "Batoul",
    "آمنه": "Ameneh", "مرضیه": "Marzieh", "طاهره": "Tahereh",
    "صدیقه": "Sedigheh", "منیره": "Monireh", "اشرف": "Ashraf",
    "اکرم": "Akram", "اعظم": "Azam", "افسانه": "Afsaneh",
    "فرزانه": "Farzaneh", "بهاره": "Bahareh", "ستاره": "Setareh",
    "مهتاب": "Mahtab", "دریا": "Darya", "باران": "Baran",
    "یاسمین": "Yasamin", "نرگس": "Narges", "گلناز": "Golnaz",
    "مهناز": "Mahnaz", "شهناز": "Shahnaz", "آیدا": "Ayda",
    "الینا": "Elina", "آوا": "Ava", "هانا": "Hana", "نورا": "Nora",
    "آنا": "Ana", "مینا": "Mina", "تینا": "Tina", "دینا": "Dina",
    "سیما": "Sima", "شیما": "Shima", "کیمیا": "Kimia", "پریا": "Parya",
    "درسا": "Dorsa", "رویا": "Roya", "دنیا": "Donya", "ثریا": "Soraya",
    "کبری": "Kobra", "صغری": "Soghra", "رعنا": "Rana", "میترا": "Mitra",
    "آنیتا": "Anita", "بیتا": "Bita", "گیتا": "Gita", "ناهید": "Nahid",
    "مهشید": "Mahshid", "خورشید": "Khorshid", "فرشید": "Farshid",
    "جمشید": "Jamshid", "رشید": "Rashid", "آزاده": "Azadeh",
    "آزیتا": "Azita", "آرزو": "Arezoo", "آرمیتا": "Armita",
    "آتنا": "Atena", "آتوسا": "Atousa", "آذر": "Azar", "آذین": "Azin",
    "آسا": "Asa", "آسیه": "Asieh", "آشنا": "Ashena", "آفتاب": "Aftab",
    "آلا": "Ala", "آلاله": "Alaleh", "آمنه": "Ameneh", "آمیتیس": "Amitis",
    "آناهیتا": "Anahita", "آنیتا": "Anita", "آوا": "Ava",
    "آویشن": "Avishan", "آیدا": "Ayda", "آیسان": "Aysan",
    "آیناز": "Aynaz", "ابر": "Abr", "ابریشم": "Abrisham",
    "احترام": "Ehteram", "اختر": "Akhtar", "ارغوان": "Arghavan",
    "ارمغان": "Armaghan", "ارم": "Eram", "ارنیکا": "Arnika",
    "ازاده": "Azadeh", "استاره": "Setareh", "اسرا": "Asra",
    "اسماء": "Asma", "اشرف": "Ashraf", "اصیل": "Asil",
    "اعظم": "Azam", "افروز": "Afrouz", "افسانه": "Afsaneh",
    "افشان": "Afshan", "افشین": "Afshin", "افکار": "Afkar",
    "افلاک": "Aflak", "افنان": "Afnan", "اقدس": "Aghdas",
    "اقلیم": "Eghlim", "اکرم": "Akram", "البرز": "Alborz",
    "الهام": "Elham", "الهه": "Elaheh", "الوان": "Alvan",
    "الوند": "Alvand", "الیکا": "Elika", "الینا": "Elina",
    "امید": "Omid", "امیر": "Amir", "امیره": "Amireh",
    "امین": "Amin", "امینه": "Amineh", "انار": "Anar",
    "اناهیتا": "Anahita", "انجمن": "Anjoman", "انسیه": "Ensieh",
    "انعام": "Enam", "انوشه": "Anousheh", "انیس": "Anis",
    "اوا": "Ava", "اوین": "Avin", "ایران": "Iran", "ایراندخت": "Irandokht",
    "ایزد": "Izad", "ایسا": "Isa", "ایسان": "Isan", "ایشان": "Ishan",
    "ایلا": "Ila", "ایلیا": "Ilya", "ایمان": "Iman", "ایمانه": "Imaneh",
    "ایمن": "Iman", "اینا": "Ina", "ایناز": "Inaz", "ایوا": "Iva",
    # surname stems and common surnames
    "کریمی": "Karimi", "محمدی": "Mohammadi", "حسینی": "Hosseini",
    "رضایی": "Rezaei", "احمدی": "Ahmadi", "موسوی": "Mousavi",
    "جعفری": "Jafari", "صادقی": "Sadeghi", "کاظمی": "Kazemi",
    "هاشمی": "Hashemi", "قاسمی": "Ghasemi", "ابراهیمی": "Ebrahimi",
    "اسماعیلی": "Esmaeili", "یوسفی": "Yousefi", "رحیمی": "Rahimi",
    "عزیزی": "Azizi", "نجفی": "Najafi", "مرادی": "Moradi",
    "حیدری": "Heydari", "رستمی": "Rostami", "اکبری": "Akbari",
    "اصغری": "Asghari", "عباسی": "Abbasi", "محمودی": "Mahmoudi",
    "حسنی": "Hasani", "رضوی": "Razavi", "علوی": "Alavi",
    "تقوی": "Taghavi", "نقوی": "Naghavi", "صفوی": "Safavi",
    "مهدوی": "Mahdavi", "سعیدی": "Saeedi", "وحیدی": "Vahidi",
    "حمیدی": "Hamidi", "مجیدی": "Majidi", "فرهادی": "Farhadi",
    "بهرامی": "Bahrami", "مراد": "Morad", "حیدر": "Heydar",
    "نجف": "Najaf", "عزیز": "Aziz", "رحمان": "Rahman", "رحمت": "Rahmat",
    "قدرت": "Ghodrat", "عزت": "Ezzat", "نعمت": "Nemat", "کرامت": "Keramat",
    "هدایت": "Hedayat", "عنایت": "Enayat", "شکر": "Shokr", "ذکر": "Zekr",
    "فضل": "Fazl", "روح": "Rouh", "نور": "Nour", "سید": "Seyed",
    "میر": "Mir", "شاه": "Shah", "حاجی": "Haji", "ملا": "Molla",
    "شیخ": "Sheikh", "خان": "Khan", "بیگ": "Beig", "آقا": "Agha",
    "خانم": "Khanom", "بانو": "Banou", "دختر": "Dokhtar", "پسر": "Pesar",
    "برادر": "Baradar", "خواهر": "Khahar", "پدر": "Pedar", "مادر": "Madar",
    "فرزند": "Farzand", "نوه": "Naveh", "عمو": "Amou", "دایی": "Dayi",
    "خاله": "Khaleh", "عمه": "Ammeh", "زن": "Zan", "مرد": "Mard",
    "بچه": "Bacheh", "کودک": "Koudak", "نوزاد": "Nozad", "جوان": "Javan",
    "پیر": "Pir", "بزرگ": "Bozorg", "کوچک": "Kouchak", "خوب": "Khoub",
    "بد": "Bad", "زشت": "Zesht", "زیبا": "Ziba", "قشنگ": "Ghashang",
    "مهربان": "Mehraban", "دلسوز": "Delsouz", "وفادار": "Vafadar",
    "صادق": "Sadegh", "راستگو": "Rastgou", "دروغگو": "Doroughgou",
    "شجاع": "Shoja", "ترسو": "Tarsou", "قوی": "Ghavi", "ضعیف": "Zaeef",
    "باهوش": "Bahoush", "نادان": "Nadan", "دانا": "Dana", "عالم": "Alem",
    "جاهل": "Jahel", "حکیم": "Hakim", "فیلسوف": "Filsouf",
    "شاعر": "Shaer", "نویسنده": "Nevisandeh", "هنرمند": "Honarmand",
    "موسیقی": "Mousighi", "نقاش": "Naghash", "مجسمه": "Mojassameh",
    "معمار": "Memar", "مهندس": "Mohandes", "دکتر": "Doktor",
    "پزشک": "Pezeshk", "پرستار": "Parastar", "معلم": "Moallem",
    "استاد": "Ostad", "دانشجو": "Daneshjou", "دانش‌آموز": "Danesh Amouz",
    "مدیر": "Modir", "رئیس": "Rais", "کارمند": "Karmand",
    "کارگر": "Kargar", "کشاورز": "Keshavarz", "بازرگان": "Bazargan",
    "تاجر": "Tajer", "فروشنده": "Foroushandeh", "خریدار": "Kharidar",
    "مشتری": "Moshtari", "ارباب": "Arbab", "نوکر": "Noukar",
    "غلام": "Gholam", "کنیز": "Kaniz", "برده": "Bardeh", "آزاد": "Azad",
    "اسیر": "Asir", "زندانی": "Zendani", "قاضی": "Ghazi", "تقی": "Taghi", "نقی": "Naghi",
    "وکیل": "Vakil", "دادستان": "Dadestan", "پلیس": "Police",
    "سرباز": "Sarbaz", "افسر": "Afsar", 
    "سرهنگ": "Sarhang", "سرگرد": "Sargord", "ستوان": "Sotvan",
    "گروهبان": "Gorouhban", "استوار": "Ostovar", "دریابان": "Daryaban",
    "دریادار": "Daryadar", "ناخدا": "Nakhoda", "ملوان": "Malavan",
    "خلبان": "Khalaban", "مهماندار": "Mehmandar", "مسافر": "Mosafer",
    "گردشگر": "Gardeshgar", "زائر": "Zaer", "حاجی": "Haji",
    "کربلایی": "Karbalayi", "مشهدی": "Mashhadi", "قمی": "Ghomi",
    "تهرانی": "Tehrani", "اصفهانی": "Esfahani", "شیرازی": "Shirazi",
    "مشهدی": "Mashhadi", "تبریزی": "Tabrizi", "اهوازی": "Ahvazi",
    "کرمانی": "Kermani", "یزدی": "Yazdi", "رشتی": "Rashti",
    "ساری": "Sari", "گرگانی": "Gorgani", "قزوینی": "Ghazvini",
    "زنجانی": "Zanjani", "همدانی": "Hamedani", "کرمانشاهی": "Kermanshahi",
    "سنندجی": "Sanandaji", "ارومیه‌ای": "Orumiehi", "اردبیلی": "Ardabili",
    "بوشهری": "Bushehri", "بندرعباسی": "Bandarabasi", "زاهدانی": "Zahedani",
    "بیرجندی": "Birjandi", "بجنوردی": "Bojnourdi", "سمنانی": "Semnani",
    "قم": "Qom", "تهران": "Tehran", "اصفهان": "Esfahan", "شیراز": "Shiraz",
    "مشهد": "Mashhad", "تبریز": "Tabriz", "اهواز": "Ahvaz",
    "کرمان": "Kerman", "یزد": "Yazd", "رشت": "Rasht", "ساری": "Sari",
    "گرگان": "Gorgan", "قزوین": "Qazvin", "زنجان": "Zanjan",
    "همدان": "Hamedan", "کرمانشاه": "Kermanshah", "سنندج": "Sanandaj",
    "ارومیه": "Orumieh", "اردبیل": "Ardabil", "بوشهر": "Bushehr",
    "بندرعباس": "Bandar Abbas", "زاهدان": "Zahedan", "بیرجند": "Birjand",
    "بجنورد": "Bojnourd", "سمنان": "Semnan", "ایلام": "Ilam",
    "خرم‌آباد": "Khorramabad", "شهرکرد": "Shahrekord", "یاسوج": "Yasouj",
    "بندرعباس": "Bandar Abbas", "قشم": "Qeshm", "کیش": "Kish",
    "چابهار": "Chabahar", "زابل": "Zabol", "ایرانشهر": "Iranshahr",
    "سراوان": "Saravan", "خاش": "Khash", "نیکشهر": "Nikshahr",
    "کنارک": "Konarak", "جاسک": "Jask", "میناب": "Minab",
    "رودان": "Roudan", "حاجی‌آباد": "Hajiabad", "بستک": "Bastak",
    "پارسیان": "Parsian", "لنگه": "Lengeh", "خمیر": "Khamir",
    "ابوموسی": "Abumousa", "سیریک": "Sirik", "بشاگرد": "Bashagerd",
}

# Surname suffixes joined to the stem (محمدزاده -> Mohammadzadeh).
_SUFFIXES = {
    "زاده": "zadeh", "پور": "pour", "نژاد": "nejad", "فر": "far",
    "نیا": "nia", "وند": "vand", "لو": "lou", "اصل": "asl",
    "مقدم": "moghaddam", "راد": "rad", "مهر": "mehr", "دوست": "doost",
    "خواه": "khah", "منش": "manesh", "آبادی": "abadi", "بیگی": "beigi",
    "خانی": "khani", "شاهی": "shahi", "طلب": "talab", "پژوه": "pazhouh",
    "گستر": "gostar", "کار": "kar", "دار": "dar", "ساز": "saz",
    "چی": "chi", "بان": "ban", "کیش": "kish", "فرد": "fard",
    "نسب": "nasab", "تبار": "tabar", "دخت": "dokht", "زاد": "zad",
    "مهر": "mehr", "نیک": "nik", "خوش": "khosh", "بد": "bad",
    "سرشت": "seresht", "نهاد": "nahad", "گوهر": "gohar", "اصل": "asl",
    "تبار": "tabar", "نژاد": "nejad", "زاده": "zadeh", "پور": "pour",
}

# Prefixes split into their own word (سیدمحمد -> Seyed Mohammad).
_PREFIXES = {"سید": "Seyed", "میر": "Mir", "شاه": "Shah", "حاجی": "Haji",
             "ملا": "Molla", "شیخ": "Sheikh", "امیر": "Amir"}

_CONSONANTS = {
    "ب": "b", "پ": "p", "ت": "t", "ث": "s", "ج": "j", "چ": "ch",
    "ح": "h", "خ": "kh", "د": "d", "ذ": "z", "ر": "r", "ز": "z",
    "ژ": "zh", "س": "s", "ش": "sh", "ص": "s", "ض": "z", "ط": "t",
    "ظ": "z", "غ": "gh", "ف": "f", "ق": "gh", "ک": "k", "گ": "g",
    "ل": "l", "م": "m", "ن": "n",
}

_ARABIC_FIX = str.maketrans({
    "ي": "ی", "ك": "ک", "ة": "ه", "ؤ": "و", "ئ": "ی", "إ": "ا",
    "أ": "ا", "ٱ": "ا", "ى": "ی", "ۀ": "ه", "‌": " ", "‍": " ",
})


def _clean(text):
    text = unicodedata.normalize("NFC", str(text or ""))
    # تقی‌پور / کریمی‌نژاد: a ZWNJ before a surname suffix joins, not splits
    text = re.sub(r"‌(زاده|پور|نژاد|فر|نیا|وند|لو|اصل|مقدم|راد|مهر|دوست|خواه|منش|آبادی|بیگی|خانی|شاهی|طلب|پژوه|گستر|کار|دار|ساز|چی|بان|کیش|فرد|نسب|تبار|دخت)\b",
                  r"\1", text)
    text = text.translate(_ARABIC_FIX)
    # drop diacritics / tatweel, keep shadda for doubling below
    text = re.sub(r"[ً-ٍَُِْٰـ]", "", text)
    return re.sub(r"\s+", " ", text).strip()


def _capitalise(word):
    parts = []
    for part in word.split("-"):
        if not part:
            continue
        if part.isupper() or part.islower():
            part = part.capitalize()
        else:
            part = part[0].upper() + part[1:]
        parts.append(part)
    return "-".join(parts)


def _transliterate(word):
    """Rule-based Persian -> Latin for a word missing from the dictionary."""
    out = []  # (text, is_vowel)
    chars = list(word)
    for i, ch in enumerate(chars):
        prev = chars[i - 1] if i else ""
        nxt = chars[i + 1] if i + 1 < len(chars) else ""
        if ch == "ّ":  # shadda doubles the previous consonant
            if out and not out[-1][1]:
                out.append((out[-1][0][-1], False))
        elif ch in "اآ":
            out.append(("a", True))
        elif ch == "و":
            if i == 0 or prev in "اآوی":
                out.append(("v", False))
            elif not nxt:
                out.append(("ou", True))
            else:
                out.append(("ou", True))
        elif ch == "ی":
            if i == 0:
                out.append(("y", False))
            elif nxt == "ا":
                out.append(("y", False))
            else:
                out.append(("i", True))
        elif ch == "ه":
            if not nxt:
                out.append(("eh" if prev and prev not in "اآوی" else "h", True))
            else:
                out.append(("h", False))
        elif ch == "ع":
            if i == 0:
                out.append(("a", True))
            elif nxt:
                out.append(("", True))
        elif ch == "ء":
            continue
        elif ch in _CONSONANTS:
            out.append((_CONSONANTS[ch], False))
        elif ch.isascii() and ch.isalpha():
            out.append((ch.lower(), ch.lower() in "aeiou"))
        # anything else (digits, punctuation) is dropped from a name
    # Insert a short vowel between consonant clusters: Persian script omits
    # it, Latin spelling needs it (کریمی krimi -> karimi).
    result = []
    for idx, (text, is_vowel) in enumerate(out):
        if (result and not is_vowel and not result[-1][1] and text
                and not (idx == len(out) - 1 and len(out) > 2)):
            result.append(("a", True))
        result.append((text, is_vowel))
    return "".join(text for text, _ in result)


def _word_to_latin(word):
    if word in _NAMES:
        return _NAMES[word]
    # surname suffix joined to a known / transliterated stem
    for suffix, latin in sorted(_SUFFIXES.items(), key=lambda kv: -len(kv[0])):
        if word.endswith(suffix) and len(word) > len(suffix) + 1:
            stem = word[: -len(suffix)]
            return _word_to_latin(stem) + latin
    # رضایی -> Rezaei, بابایی -> Babaei
    if word.endswith("یی") and len(word) > 3:
        return _word_to_latin(word[:-2]) + "ei"
    # کریمی -> Karimi (known stem + ی)
    if word.endswith("ی") and len(word) > 2:
        stem = word[:-1]
        if stem in _NAMES:
            base = _NAMES[stem]
            return base + ("" if base.endswith("i") else "i")
        if stem.endswith("ه"):
            return _word_to_latin(stem) + "i"
    # سیدمحمد -> Seyed Mohammad
    for prefix, latin in _PREFIXES.items():
        if word.startswith(prefix) and word[len(prefix):] in _NAMES:
            return f"{latin} {_NAMES[word[len(prefix):]]}"
    # عبدال... joined: عبدالحسین -> Abdolhossein
    if word.startswith("عبدال") and len(word) > 5:
        rest = word[5:]
        return "Abdol" + _word_to_latin(rest).lower()
    if word.startswith("عبد") and len(word) > 3 and word[3:] in _NAMES:
        return "Abdol" + _NAMES[word[3:]].lower()
    return _capitalise(_transliterate(word))


def normalize_customer_name(value):
    """Return the name in English spelling with each word capitalised.

    Latin input is only capitalised (reza karimi -> Reza Karimi); Persian
    input is transliterated first (رضا کریمی -> Reza Karimi). Mixed input
    is handled word by word.
    """
    cleaned = _clean(value)
    if not cleaned:
        return ""
    words = []
    for word in cleaned.split(" "):
        if re.search(r"[؀-ۿ]", word):
            words.extend(_capitalise(part) for part in _word_to_latin(word).split(" "))
        else:
            words.append(_capitalise(word))
    return " ".join(w for w in words if w)
