import type { Language, LocationFilter } from '../types';
import { getCountryByCode } from '../lib/countries';

export interface NeighborhoodOption {
  id: string;
  nameAr: string;
  nameEn: string;
}

export interface CityOption {
  id: string;
  nameAr: string;
  nameEn: string;
  neighborhoods: NeighborhoodOption[];
}

export interface CountryLocation {
  code: string;
  nameAr: string;
  nameEn: string;
  cities: CityOption[];
}

export const DEFAULT_LOCATION_FILTER: LocationFilter = {
  country: 'GLOBAL',
  city: 'ALL',
  neighborhood: 'ALL',
};

export const LOCATIONS: CountryLocation[] = [
  {
    code: 'MA',
    nameAr: 'المغرب',
    nameEn: 'Morocco',
    cities: [
      {
        id: 'casablanca',
        nameAr: 'الدار البيضاء',
        nameEn: 'Casablanca',
        neighborhoods: [
          { id: 'maarif', nameAr: 'المعاريف', nameEn: 'Maarif' },
          { id: 'anfa', nameAr: 'أنفا', nameEn: 'Anfa' },
          { id: 'ain_diab', nameAr: 'عين دياب', nameEn: 'Ain Diab' },
          { id: 'sidi_maarouf', nameAr: 'سيدي معروف', nameEn: 'Sidi Maarouf' },
          { id: 'bourgogne', nameAr: 'بورغون', nameEn: 'Bourgogne' },
        ],
      },
      {
        id: 'agadir',
        nameAr: 'أكادير',
        nameEn: 'Agadir',
        neighborhoods: [
          { id: 'talborjt', nameAr: 'تالبرجت', nameEn: 'Talborjt' },
          { id: 'anza', nameAr: 'أنزا', nameEn: 'Anza' },
          { id: 'dakhla', nameAr: 'الداخلة', nameEn: 'Dakhla' },
          { id: 'hay_salam', nameAr: 'حي السلام', nameEn: 'Hay Salam' },
          { id: 'bensergao', nameAr: 'بنسركاو', nameEn: 'Bensergao' },
        ],
      },
      {
        id: 'marrakech',
        nameAr: 'مراكش',
        nameEn: 'Marrakech',
        neighborhoods: [
          { id: 'gueliz', nameAr: 'جليز', nameEn: 'Gueliz' },
          { id: 'medina', nameAr: 'المدينة القديمة', nameEn: 'Medina' },
          { id: 'palmeraie', nameAr: 'النخيل', nameEn: 'Palmeraie' },
          { id: 'agdal_marrakech', nameAr: 'أكدال', nameEn: 'Agdal' },
        ],
      },
      {
        id: 'rabat',
        nameAr: 'الرباط',
        nameEn: 'Rabat',
        neighborhoods: [
          { id: 'agdal', nameAr: 'أكدال', nameEn: 'Agdal' },
          { id: 'hassan', nameAr: 'حسان', nameEn: 'Hassan' },
          { id: 'hay_riad', nameAr: 'حي الرياض', nameEn: 'Hay Riad' },
          { id: 'souissi', nameAr: 'السويسي', nameEn: 'Souissi' },
        ],
      },
    ],
  },
  {
    code: 'SA',
    nameAr: 'السعودية',
    nameEn: 'Saudi Arabia',
    cities: [
      {
        id: 'riyadh',
        nameAr: 'الرياض',
        nameEn: 'Riyadh',
        neighborhoods: [
          { id: 'olaya', nameAr: 'العليا', nameEn: 'Al Olaya' },
          { id: 'nakheel', nameAr: 'النخيل', nameEn: 'Al Nakheel' },
          { id: 'hittin', nameAr: 'حطين', nameEn: 'Hittin' },
          { id: 'yasmin', nameAr: 'الياسمين', nameEn: 'Al Yasmin' },
          { id: 'malqa', nameAr: 'الملقا', nameEn: 'Al Malqa' },
        ],
      },
      {
        id: 'jeddah',
        nameAr: 'جدة',
        nameEn: 'Jeddah',
        neighborhoods: [
          { id: 'hamra', nameAr: 'الحمراء', nameEn: 'Al Hamra' },
          { id: 'rawdah', nameAr: 'الروضة', nameEn: 'Al Rawdah' },
          { id: 'shati', nameAr: 'الشاطئ', nameEn: 'Al Shati' },
          { id: 'tahlia', nameAr: 'التحلية', nameEn: 'Tahlia' },
        ],
      },
      {
        id: 'dammam',
        nameAr: 'الدمام',
        nameEn: 'Dammam',
        neighborhoods: [
          { id: 'shati_dammam', nameAr: 'الشاطئ', nameEn: 'Al Shati' },
          { id: 'faisaliyah', nameAr: 'الفيصلية', nameEn: 'Al Faisaliyah' },
          { id: 'mazruiyah', nameAr: 'المزروعية', nameEn: 'Al Mazruiyah' },
          { id: 'uhud', nameAr: 'أحد', nameEn: 'Uhud' },
        ],
      },
    ],
  },
  {
    code: 'AE',
    nameAr: 'الإمارات',
    nameEn: 'UAE',
    cities: [
      {
        id: 'dubai',
        nameAr: 'دبي',
        nameEn: 'Dubai',
        neighborhoods: [
          { id: 'marina', nameAr: 'دبي مارينا', nameEn: 'Dubai Marina' },
          { id: 'downtown', nameAr: 'داون تاون', nameEn: 'Downtown Dubai' },
          { id: 'jumeirah', nameAr: 'جميرا', nameEn: 'Jumeirah' },
          { id: 'deira', nameAr: 'ديرة', nameEn: 'Deira' },
          { id: 'business_bay', nameAr: 'الخليج التجاري', nameEn: 'Business Bay' },
        ],
      },
      {
        id: 'abu_dhabi',
        nameAr: 'أبوظبي',
        nameEn: 'Abu Dhabi',
        neighborhoods: [
          { id: 'corniche', nameAr: 'الكورنيش', nameEn: 'Corniche' },
          { id: 'al_reem', nameAr: 'جزيرة الريم', nameEn: 'Al Reem Island' },
          { id: 'khalidiyah', nameAr: 'الخالدية', nameEn: 'Al Khalidiyah' },
          { id: 'mbz_city', nameAr: 'مدينة محمد بن زايد', nameEn: 'MBZ City' },
        ],
      },
      {
        id: 'sharjah',
        nameAr: 'الشارقة',
        nameEn: 'Sharjah',
        neighborhoods: [
          { id: 'al_majaz', nameAr: 'المجاز', nameEn: 'Al Majaz' },
          { id: 'al_khan', nameAr: 'الخان', nameEn: 'Al Khan' },
          { id: 'al_nahda', nameAr: 'النهدة', nameEn: 'Al Nahda' },
          { id: 'al_qasimia', nameAr: 'القاسمية', nameEn: 'Al Qasimia' },
        ],
      },
    ],
  },
  {
    code: 'EG',
    nameAr: 'مصر',
    nameEn: 'Egypt',
    cities: [
      {
        id: 'cairo',
        nameAr: 'القاهرة',
        nameEn: 'Cairo',
        neighborhoods: [
          { id: 'nasr_city', nameAr: 'مدينة نصر', nameEn: 'Nasr City' },
          { id: 'maadi', nameAr: 'المعادي', nameEn: 'Maadi' },
          { id: 'fifth_settlement', nameAr: 'التجمع الخامس', nameEn: 'Fifth Settlement' },
          { id: 'heliopolis', nameAr: 'مصر الجديدة', nameEn: 'Heliopolis' },
          { id: 'downtown_cairo', nameAr: 'وسط البلد', nameEn: 'Downtown' },
        ],
      },
      {
        id: 'giza',
        nameAr: 'الجيزة',
        nameEn: 'Giza',
        neighborhoods: [
          { id: 'mohandessin', nameAr: 'المهندسين', nameEn: 'Mohandessin' },
          { id: 'dokki', nameAr: 'الدقي', nameEn: 'Dokki' },
          { id: 'october', nameAr: '6 أكتوبر', nameEn: '6th of October' },
          { id: 'sheikh_zayed', nameAr: 'الشيخ زايد', nameEn: 'Sheikh Zayed' },
        ],
      },
      {
        id: 'alexandria',
        nameAr: 'الإسكندرية',
        nameEn: 'Alexandria',
        neighborhoods: [
          { id: 'smouha', nameAr: 'سموحة', nameEn: 'Smouha' },
          { id: 'sidi_gaber', nameAr: 'سيدي جابر', nameEn: 'Sidi Gaber' },
          { id: 'san_stefano', nameAr: 'سان ستيفانو', nameEn: 'San Stefano' },
          { id: 'montaza', nameAr: 'المنتزه', nameEn: 'Montaza' },
        ],
      },
    ],
  },
  {
    code: 'JO',
    nameAr: 'الأردن',
    nameEn: 'Jordan',
    cities: [
      {
        id: 'amman',
        nameAr: 'عمّان',
        nameEn: 'Amman',
        neighborhoods: [
          { id: 'abdoun', nameAr: 'عبدون', nameEn: 'Abdoun' },
          { id: 'shmeisani', nameAr: 'الشميساني', nameEn: 'Shmeisani' },
          { id: 'sweifieh', nameAr: 'الصويفية', nameEn: 'Sweifieh' },
          { id: 'tlaa_al_ali', nameAr: 'تلاع العلي', nameEn: 'Tlaa Al Ali' },
          { id: 'jabal_amman', nameAr: 'جبل عمّان', nameEn: 'Jabal Amman' },
        ],
      },
    ],
  },
  {
    code: 'DZ',
    nameAr: 'الجزائر',
    nameEn: 'Algeria',
    cities: [
      {
        id: 'algiers',
        nameAr: 'الجزائر',
        nameEn: 'Algiers',
        neighborhoods: [
          { id: 'bab_el_oued', nameAr: 'باب الواد', nameEn: 'Bab El Oued' },
          { id: 'hydra', nameAr: 'حيدرة', nameEn: 'Hydra' },
          { id: 'bir_mourad_rais', nameAr: 'بئر مراد رايس', nameEn: 'Bir Mourad Rais' },
          { id: 'bab_ezzouar', nameAr: 'باب الزوار', nameEn: 'Bab Ezzouar' },
        ],
      },
      {
        id: 'oran',
        nameAr: 'وهران',
        nameEn: 'Oran',
        neighborhoods: [
          { id: 'oran_center', nameAr: 'وسط المدينة', nameEn: 'City Center' },
          { id: 'es_senia', nameAr: 'السانية', nameEn: 'Es Senia' },
          { id: 'bir_el_djir', nameAr: 'بئر الجير', nameEn: 'Bir El Djir' },
          { id: 'usto', nameAr: 'أيسطو', nameEn: 'USTO' },
        ],
      },
    ],
  },
  {
    code: 'US',
    nameAr: 'الولايات المتحدة',
    nameEn: 'United States',
    cities: [
      {
        id: 'new_york',
        nameAr: 'نيويورك',
        nameEn: 'New York',
        neighborhoods: [
          { id: 'manhattan', nameAr: 'مانهاتن', nameEn: 'Manhattan' },
          { id: 'brooklyn', nameAr: 'بروكلين', nameEn: 'Brooklyn' },
          { id: 'queens', nameAr: 'كوينز', nameEn: 'Queens' },
          { id: 'soho_ny', nameAr: 'سوهو', nameEn: 'SoHo' },
        ],
      },
      {
        id: 'los_angeles',
        nameAr: 'لوس أنجلوس',
        nameEn: 'Los Angeles',
        neighborhoods: [
          { id: 'hollywood', nameAr: 'هوليوود', nameEn: 'Hollywood' },
          { id: 'santa_monica', nameAr: 'سانتا مونيكا', nameEn: 'Santa Monica' },
          { id: 'beverly_hills', nameAr: 'بيفرلي هيلز', nameEn: 'Beverly Hills' },
          { id: 'dtla', nameAr: 'داون تاون', nameEn: 'Downtown LA' },
        ],
      },
      {
        id: 'miami',
        nameAr: 'ميامي',
        nameEn: 'Miami',
        neighborhoods: [
          { id: 'south_beach', nameAr: 'ساوث بيتش', nameEn: 'South Beach' },
          { id: 'brickell', nameAr: 'بريكل', nameEn: 'Brickell' },
          { id: 'wynwood', nameAr: 'وينوود', nameEn: 'Wynwood' },
          { id: 'downtown_miami', nameAr: 'داون تاون', nameEn: 'Downtown Miami' },
        ],
      },
    ],
  },
  {
    code: 'FR',
    nameAr: 'فرنسا',
    nameEn: 'France',
    cities: [
      {
        id: 'paris',
        nameAr: 'باريس',
        nameEn: 'Paris',
        neighborhoods: [
          { id: 'champs_elysees', nameAr: 'الشانزليزيه', nameEn: 'Champs-Élysées' },
          { id: 'le_marais', nameAr: 'لو ماريه', nameEn: 'Le Marais' },
          { id: 'montmartre', nameAr: 'مونمارتر', nameEn: 'Montmartre' },
          { id: 'latin_quarter', nameAr: 'الحي اللاتيني', nameEn: 'Latin Quarter' },
        ],
      },
      {
        id: 'marseille',
        nameAr: 'مارسيليا',
        nameEn: 'Marseille',
        neighborhoods: [
          { id: 'vieux_port', nameAr: 'الميناء القديم', nameEn: 'Vieux-Port' },
          { id: 'prado', nameAr: 'برادو', nameEn: 'Prado' },
          { id: 'castellane', nameAr: 'كاستيلان', nameEn: 'Castellane' },
        ],
      },
      {
        id: 'lyon',
        nameAr: 'ليون',
        nameEn: 'Lyon',
        neighborhoods: [
          { id: 'bellecour', nameAr: 'بيلكور', nameEn: 'Bellecour' },
          { id: 'part_dieu', nameAr: 'بارت ديو', nameEn: 'Part-Dieu' },
          { id: 'vieux_lyon', nameAr: 'فيو ليون', nameEn: 'Vieux Lyon' },
        ],
      },
    ],
  },
  {
    code: 'ES',
    nameAr: 'إسبانيا',
    nameEn: 'Spain',
    cities: [
      {
        id: 'madrid',
        nameAr: 'مدريد',
        nameEn: 'Madrid',
        neighborhoods: [
          { id: 'salamanca', nameAr: 'سالامانكا', nameEn: 'Salamanca' },
          { id: 'chueca', nameAr: 'تشويكا', nameEn: 'Chueca' },
          { id: 'chamberi', nameAr: 'شامبيري', nameEn: 'Chamberí' },
          { id: 'centro_madrid', nameAr: 'سنترو', nameEn: 'Centro' },
        ],
      },
      {
        id: 'barcelona',
        nameAr: 'برشلونة',
        nameEn: 'Barcelona',
        neighborhoods: [
          { id: 'eixample', nameAr: 'إيشامبلي', nameEn: 'Eixample' },
          { id: 'gracia', nameAr: 'غراسيا', nameEn: 'Gràcia' },
          { id: 'el_born', nameAr: 'إل بورن', nameEn: 'El Born' },
          { id: 'barceloneta', nameAr: 'بارسيلونيتا', nameEn: 'Barceloneta' },
        ],
      },
    ],
  },
  {
    code: 'GB',
    nameAr: 'المملكة المتحدة',
    nameEn: 'United Kingdom',
    cities: [
      {
        id: 'london',
        nameAr: 'لندن',
        nameEn: 'London',
        neighborhoods: [
          { id: 'soho_london', nameAr: 'سوهو', nameEn: 'Soho' },
          { id: 'kensington', nameAr: 'كينسينغتون', nameEn: 'Kensington' },
          { id: 'camden', nameAr: 'كامدن', nameEn: 'Camden' },
          { id: 'canary_wharf', nameAr: 'كناري وارف', nameEn: 'Canary Wharf' },
        ],
      },
      {
        id: 'manchester',
        nameAr: 'مانشستر',
        nameEn: 'Manchester',
        neighborhoods: [
          { id: 'northern_quarter', nameAr: 'نورثرن كوارتر', nameEn: 'Northern Quarter' },
          { id: 'didsbury', nameAr: 'ديدسبري', nameEn: 'Didsbury' },
          { id: 'salford_quays', nameAr: 'سالفورد كيز', nameEn: 'Salford Quays' },
          { id: 'city_centre_mcr', nameAr: 'سنترو', nameEn: 'City Centre' },
        ],
      },
      {
        id: 'birmingham',
        nameAr: 'برمنغهام',
        nameEn: 'Birmingham',
        neighborhoods: [
          { id: 'city_centre_bhx', nameAr: 'وسط المدينة', nameEn: 'City Centre' },
          { id: 'edgbaston', nameAr: 'إدغباستون', nameEn: 'Edgbaston' },
          { id: 'digbeth', nameAr: 'ديغبيث', nameEn: 'Digbeth' },
          { id: 'jewellery_quarter', nameAr: 'حي المجوهرات', nameEn: 'Jewellery Quarter' },
        ],
      },
    ],
  },
  {
    code: 'CA',
    nameAr: 'كندا',
    nameEn: 'Canada',
    cities: [
      {
        id: 'toronto',
        nameAr: 'تورونتو',
        nameEn: 'Toronto',
        neighborhoods: [
          { id: 'downtown_toronto', nameAr: 'داون تاون', nameEn: 'Downtown' },
          { id: 'yorkville', nameAr: 'يوركفيل', nameEn: 'Yorkville' },
          { id: 'north_york', nameAr: 'نورث يورك', nameEn: 'North York' },
          { id: 'scarborough', nameAr: 'سكاربورو', nameEn: 'Scarborough' },
        ],
      },
      {
        id: 'vancouver',
        nameAr: 'فانكوفر',
        nameEn: 'Vancouver',
        neighborhoods: [
          { id: 'downtown_vancouver', nameAr: 'داون تاون', nameEn: 'Downtown' },
          { id: 'yaletown', nameAr: 'ييلتاون', nameEn: 'Yaletown' },
          { id: 'kitsilano', nameAr: 'كيتسيلانو', nameEn: 'Kitsilano' },
          { id: 'gastown', nameAr: 'غاستاون', nameEn: 'Gastown' },
        ],
      },
      {
        id: 'montreal',
        nameAr: 'مونتريال',
        nameEn: 'Montreal',
        neighborhoods: [
          { id: 'downtown_montreal', nameAr: 'وسط المدينة', nameEn: 'Downtown' },
          { id: 'old_montreal', nameAr: 'مونتريال القديمة', nameEn: 'Old Montreal' },
          { id: 'plateau', nameAr: 'لو بلاتو', nameEn: 'Le Plateau' },
          { id: 'westmount', nameAr: 'ويستماونت', nameEn: 'Westmount' },
        ],
      },
    ],
  },
  {
    code: 'AU',
    nameAr: 'أستراليا',
    nameEn: 'Australia',
    cities: [
      {
        id: 'sydney',
        nameAr: 'سيدني',
        nameEn: 'Sydney',
        neighborhoods: [
          { id: 'sydney_cbd', nameAr: 'وسط سيدني', nameEn: 'Sydney CBD' },
          { id: 'bondi', nameAr: 'بونداي', nameEn: 'Bondi' },
          { id: 'surry_hills', nameAr: 'ساري هيلز', nameEn: 'Surry Hills' },
          { id: 'parramatta', nameAr: 'باراماتا', nameEn: 'Parramatta' },
        ],
      },
      {
        id: 'melbourne',
        nameAr: 'ملبورن',
        nameEn: 'Melbourne',
        neighborhoods: [
          { id: 'melbourne_cbd', nameAr: 'وسط ملبورن', nameEn: 'Melbourne CBD' },
          { id: 'southbank', nameAr: 'ساوث بانك', nameEn: 'Southbank' },
          { id: 'fitzroy', nameAr: 'فيتزروي', nameEn: 'Fitzroy' },
          { id: 'st_kilda', nameAr: 'سانت كيلدا', nameEn: 'St Kilda' },
        ],
      },
      {
        id: 'brisbane',
        nameAr: 'بريزبن',
        nameEn: 'Brisbane',
        neighborhoods: [
          { id: 'brisbane_cbd', nameAr: 'وسط بريزبن', nameEn: 'Brisbane CBD' },
          { id: 'south_brisbane', nameAr: 'ساوث بريزبن', nameEn: 'South Brisbane' },
          { id: 'fortitude_valley', nameAr: 'فورتيتيود فالي', nameEn: 'Fortitude Valley' },
          { id: 'new_farm', nameAr: 'نيو فارم', nameEn: 'New Farm' },
        ],
      },
    ],
  },
  {
    code: 'DE',
    nameAr: 'ألمانيا',
    nameEn: 'Germany',
    cities: [
      {
        id: 'berlin',
        nameAr: 'برلين',
        nameEn: 'Berlin',
        neighborhoods: [
          { id: 'mitte', nameAr: 'ميتي', nameEn: 'Mitte' },
          { id: 'kreuzberg', nameAr: 'كرويتسبيرغ', nameEn: 'Kreuzberg' },
          { id: 'charlottenburg', nameAr: 'شارلوتنبورغ', nameEn: 'Charlottenburg' },
          { id: 'neukolln', nameAr: 'نويكولن', nameEn: 'Neukölln' },
        ],
      },
      {
        id: 'munich',
        nameAr: 'ميونخ',
        nameEn: 'Munich',
        neighborhoods: [
          { id: 'altstadt_muc', nameAr: 'المدينة القديمة', nameEn: 'Altstadt' },
          { id: 'schwabing', nameAr: 'شفابينغ', nameEn: 'Schwabing' },
          { id: 'maxvorstadt', nameAr: 'ماكسفورشتات', nameEn: 'Maxvorstadt' },
          { id: 'haidhausen', nameAr: 'هايدهاوزن', nameEn: 'Haidhausen' },
        ],
      },
      {
        id: 'hamburg',
        nameAr: 'هامبورغ',
        nameEn: 'Hamburg',
        neighborhoods: [
          { id: 'altstadt_ham', nameAr: 'وسط المدينة', nameEn: 'Altstadt' },
          { id: 'altona', nameAr: 'ألتونا', nameEn: 'Altona' },
          { id: 'st_pauli', nameAr: 'سانت باولي', nameEn: 'St. Pauli' },
          { id: 'hafencity', nameAr: 'هافن سيتي', nameEn: 'HafenCity' },
        ],
      },
    ],
  },
  {
    code: 'NL',
    nameAr: 'هولندا',
    nameEn: 'Netherlands',
    cities: [
      {
        id: 'amsterdam',
        nameAr: 'أمستردام',
        nameEn: 'Amsterdam',
        neighborhoods: [
          { id: 'centrum_ams', nameAr: 'المركز', nameEn: 'Centrum' },
          { id: 'jordaan', nameAr: 'جوردان', nameEn: 'Jordaan' },
          { id: 'de_pijp', nameAr: 'دي بايب', nameEn: 'De Pijp' },
          { id: 'amsterdam_zuid', nameAr: 'أمستردام زاود', nameEn: 'Amsterdam Zuid' },
        ],
      },
      {
        id: 'rotterdam',
        nameAr: 'روتردام',
        nameEn: 'Rotterdam',
        neighborhoods: [
          { id: 'centrum_rtm', nameAr: 'المركز', nameEn: 'Centrum' },
          { id: 'kralingen', nameAr: 'كرالينغن', nameEn: 'Kralingen' },
          { id: 'delfshaven', nameAr: 'ديلفسهافن', nameEn: 'Delfshaven' },
          { id: 'kop_van_zuid', nameAr: 'كوب فان زاود', nameEn: 'Kop van Zuid' },
        ],
      },
    ],
  },
  {
    code: 'CH',
    nameAr: 'سويسرا',
    nameEn: 'Switzerland',
    cities: [
      {
        id: 'zurich',
        nameAr: 'زيورخ',
        nameEn: 'Zurich',
        neighborhoods: [
          { id: 'altstadt_zrh', nameAr: 'المدينة القديمة', nameEn: 'Altstadt' },
          { id: 'seefeld', nameAr: 'سيفيلد', nameEn: 'Seefeld' },
          { id: 'enge', nameAr: 'إينغي', nameEn: 'Enge' },
          { id: 'oerlikon', nameAr: 'أورليكون', nameEn: 'Oerlikon' },
        ],
      },
      {
        id: 'geneva',
        nameAr: 'جنيف',
        nameEn: 'Geneva',
        neighborhoods: [
          { id: 'vieille_ville_gva', nameAr: 'المدينة القديمة', nameEn: 'Vieille Ville' },
          { id: 'eaux_vives', nameAr: 'أو فيف', nameEn: 'Eaux-Vives' },
          { id: 'paquis', nameAr: 'باكيس', nameEn: 'Pâquis' },
          { id: 'carouge', nameAr: 'كاروج', nameEn: 'Carouge' },
        ],
      },
    ],
  },
  {
    code: 'SE',
    nameAr: 'السويد',
    nameEn: 'Sweden',
    cities: [
      {
        id: 'stockholm',
        nameAr: 'ستوكهولم',
        nameEn: 'Stockholm',
        neighborhoods: [
          { id: 'norrmalm', nameAr: 'نورمالم', nameEn: 'Norrmalm' },
          { id: 'sodermalm', nameAr: 'سودرمالم', nameEn: 'Södermalm' },
          { id: 'ostermalm', nameAr: 'أوسترمالم', nameEn: 'Östermalm' },
          { id: 'gamla_stan', nameAr: 'غاملا ستان', nameEn: 'Gamla Stan' },
        ],
      },
    ],
  },
  {
    code: 'NO',
    nameAr: 'النرويج',
    nameEn: 'Norway',
    cities: [
      {
        id: 'oslo',
        nameAr: 'أوسلو',
        nameEn: 'Oslo',
        neighborhoods: [
          { id: 'sentrum_oslo', nameAr: 'وسط المدينة', nameEn: 'Sentrum' },
          { id: 'grunerlokka', nameAr: 'غرونرلوكا', nameEn: 'Grünerløkka' },
          { id: 'frogner', nameAr: 'فروغنر', nameEn: 'Frogner' },
          { id: 'aker_brygge', nameAr: 'آكر بريغي', nameEn: 'Aker Brygge' },
        ],
      },
    ],
  },
  {
    code: 'IT',
    nameAr: 'إيطاليا',
    nameEn: 'Italy',
    cities: [
      {
        id: 'milan',
        nameAr: 'ميلانو',
        nameEn: 'Milan',
        neighborhoods: [
          { id: 'centro_milano', nameAr: 'وسط المدينة', nameEn: 'Centro Storico' },
          { id: 'brera', nameAr: 'بريرا', nameEn: 'Brera' },
          { id: 'navigli', nameAr: 'نافيلي', nameEn: 'Navigli' },
          { id: 'porta_nuova', nameAr: 'بورتا نوفا', nameEn: 'Porta Nuova' },
        ],
      },
      {
        id: 'rome',
        nameAr: 'روما',
        nameEn: 'Rome',
        neighborhoods: [
          { id: 'centro_roma', nameAr: 'وسط المدينة', nameEn: 'Centro Storico' },
          { id: 'trastevere', nameAr: 'تراستيفيري', nameEn: 'Trastevere' },
          { id: 'prati', nameAr: 'براتي', nameEn: 'Prati' },
          { id: 'monti', nameAr: 'مونتي', nameEn: 'Monti' },
        ],
      },
    ],
  },
  {
    code: 'KW',
    nameAr: 'الكويت',
    nameEn: 'Kuwait',
    cities: [
      {
        id: 'kuwait_city',
        nameAr: 'مدينة الكويت',
        nameEn: 'Kuwait City',
        neighborhoods: [
          { id: 'sharq', nameAr: 'شرق', nameEn: 'Sharq' },
          { id: 'dasman', nameAr: 'دسمان', nameEn: 'Dasman' },
          { id: 'mirqab', nameAr: 'المرقاب', nameEn: 'Mirqab' },
        ],
      },
      {
        id: 'salmiya',
        nameAr: 'السالمية',
        nameEn: 'Salmiya',
        neighborhoods: [
          { id: 'salmiya_center', nameAr: 'وسط السالمية', nameEn: 'Central Salmiya' },
          { id: 'salem_al_mubarak', nameAr: 'شارع سالم المبارك', nameEn: 'Salem Al Mubarak' },
          { id: 'marina_kw', nameAr: 'المارينا', nameEn: 'Marina District' },
        ],
      },
      {
        id: 'hawalli',
        nameAr: 'حولي',
        nameEn: 'Hawalli',
        neighborhoods: [
          { id: 'hawalli_center', nameAr: 'مركز حولي', nameEn: 'Hawalli Center' },
          { id: 'jabriya', nameAr: 'الجابرية', nameEn: 'Jabriya' },
          { id: 'salwa', nameAr: 'سلوى', nameEn: 'Salwa' },
        ],
      },
    ],
  },
  {
    code: 'QA',
    nameAr: 'قطر',
    nameEn: 'Qatar',
    cities: [
      {
        id: 'doha',
        nameAr: 'الدوحة',
        nameEn: 'Doha',
        neighborhoods: [
          { id: 'west_bay', nameAr: 'الخليج الغربي', nameEn: 'West Bay' },
          { id: 'the_pearl', nameAr: 'اللؤلؤة', nameEn: 'The Pearl' },
          { id: 'msheireb', nameAr: 'مشيرب', nameEn: 'Msheireb' },
          { id: 'al_sadd', nameAr: 'السد', nameEn: 'Al Sadd' },
        ],
      },
      {
        id: 'lusail',
        nameAr: 'لوسيل',
        nameEn: 'Lusail',
        neighborhoods: [
          { id: 'marina_lusail', nameAr: 'مارينا لوسيل', nameEn: 'Lusail Marina' },
          { id: 'foxhills', nameAr: 'فوكس هيلز', nameEn: 'Fox Hills' },
          { id: 'energy_city', nameAr: 'مدينة الطاقة', nameEn: 'Energy City' },
        ],
      },
      {
        id: 'al_wakrah',
        nameAr: 'الوكرة',
        nameEn: 'Al Wakrah',
        neighborhoods: [
          { id: 'al_wakrah_center', nameAr: 'وسط الوكرة', nameEn: 'Al Wakrah Center' },
          { id: 'al_wukair', nameAr: 'الوكير', nameEn: 'Al Wukair' },
          { id: 'souq_wakrah', nameAr: 'سوق الوكرة', nameEn: 'Souq Al Wakrah' },
        ],
      },
    ],
  },
];

export function getCountryLocation(countryCode: string): CountryLocation | undefined {
  return LOCATIONS.find((c) => c.code === countryCode);
}

export function getCitiesByCountry(countryCode: string): CityOption[] {
  return getCountryLocation(countryCode)?.cities ?? [];
}

export function getNeighborhoodsByCity(countryCode: string, cityId: string): NeighborhoodOption[] {
  if (!countryCode || !cityId || cityId === 'ALL') return [];
  const city = getCitiesByCountry(countryCode).find((c) => c.id === cityId);
  return city?.neighborhoods ?? [];
}

export function formatReelLocation(
  loc: { country?: string; city?: string; neighborhood?: string },
  lang: Language
): string {
  const code = loc.country || 'GLOBAL';
  if (code === 'GLOBAL') {
    return lang === 'ar' ? 'عالمي' : 'Global';
  }

  if (loc.city && loc.city !== 'ALL') {
    const cityObj = getCitiesByCountry(code).find((c) => c.id === loc.city);
    if (cityObj) {
      const cityName = lang === 'ar' ? cityObj.nameAr : cityObj.nameEn;
      if (loc.neighborhood && loc.neighborhood !== 'ALL') {
        const nbObj = cityObj.neighborhoods.find((n) => n.id === loc.neighborhood);
        if (nbObj) {
          const nbName = lang === 'ar' ? nbObj.nameAr : nbObj.nameEn;
          return `${cityName} • ${nbName}`;
        }
      }
      return cityName;
    }
  }

  const country = getCountryByCode(code);
  return lang === 'ar' ? country.nameAr : country.nameEn;
}

export function matchesLocationFilter(
  reel: { country?: string; city?: string; neighborhood?: string },
  filter: LocationFilter
): boolean {
  if (!filter.country || filter.country === 'GLOBAL') return true;
  const reelCountry = reel.country || 'GLOBAL';

  if (filter.city && filter.city !== 'ALL') {
    if (reelCountry !== filter.country) return false;
    if (reel.city !== filter.city) return false;
    if (filter.neighborhood && filter.neighborhood !== 'ALL') {
      return reel.neighborhood === filter.neighborhood;
    }
    return true;
  }

  return reelCountry === filter.country || reelCountry === 'GLOBAL';
}
