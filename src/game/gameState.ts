import type { HairStyleId } from './character';
import type { EnvironmentId, WeatherMode } from './types';
import { GLB_VEHICLE_SPECS } from './vehicleCatalog';

export type ShopCategory =
  | 'grocery'
  | 'restaurant'
  | 'dhaba'
  | 'mart'
  | 'fast_food'
  | 'outfit'
  | 'farm'
  | 'pharmacy'
  | 'barber'
  | 'pump'
  | 'electronics'
  | 'furniture';

export interface ItemDef {
  id: string;
  name: string;
  price: number;
  sellPrice?: number;
  category:
    | 'food'
    | 'drink'
    | 'hygiene'
    | 'medicine'
    | 'seed'
    | 'fertilizer'
    | 'fuel'
    | 'produce'
    | 'electronics'
    | 'furniture';
  hunger?: number;
  thirst?: number;
  energy?: number;
  health?: number;
  hygiene?: number;
  sleep?: number;
  desc: string;
}

/** Regional Economy: Village has lower affordable rates; City Mandi pays +50% more for village crops, milk, eggs & wool */
export function getRegionalPrice(basePrice: number, env: EnvironmentId, mode: 'buy' | 'sell' = 'buy'): number {
  if (mode === 'buy') {
    return env === 'village'
      ? Math.max(10, Math.round((basePrice * 0.8) / 5) * 5)
      : Math.max(15, Math.round((basePrice * 1.32) / 10) * 10);
  }
  return env === 'village' ? Math.round(basePrice) : Math.round(basePrice * 1.5);
}

export const SHOP_ITEMS: Record<string, ItemDef> = {
  roti: { id: 'roti', name: 'Fresh Roti (x2)', price: 30, category: 'food', hunger: 20, energy: 8, desc: 'Warm tandoori roti' },
  water: { id: 'water', name: 'Water Bottle', price: 40, category: 'drink', thirst: 36, energy: 5, desc: 'Clean drinking water' },
  chai: { id: 'chai', name: 'Doodh Patti Chai', price: 60, category: 'drink', thirst: 18, hunger: 6, energy: 22, sleep: 12, desc: 'Hot Punjabi milk tea' },
  bread: { id: 'bread', name: 'Bakery Bread', price: 120, category: 'food', hunger: 30, energy: 12, desc: 'Soft daily loaf' },
  sugar_oil: { id: 'sugar_oil', name: 'Ration Pack (Atta/Oil)', price: 980, category: 'food', hunger: 65, energy: 28, health: 10, desc: 'Flour, rice, sugar & cooking oil' },
  milk: { id: 'milk', name: 'Fresh Milk (1L)', price: 150, sellPrice: 120, category: 'drink', thirst: 28, hunger: 16, health: 8, desc: 'Pure dairy milk (Village 1× Rs.120 · City 1.5× Rs.180!)' },
  goat_milk: { id: 'goat_milk', name: 'Goat Milk (Bakri Doodh)', price: 200, sellPrice: 160, category: 'drink', thirst: 30, hunger: 18, energy: 16, health: 12, desc: 'Healthy desi bakri ka doodh (Village 1× Rs.160 · City 1.5× Rs.240!)' },
  eggs: { id: 'eggs', name: 'Eggs (1 Dozen)', price: 240, sellPrice: 190, category: 'food', hunger: 40, energy: 18, health: 6, desc: 'Farm fresh eggs (Village 1× Rs.190 · City 1.5× Rs.285!)' },
  wool: { id: 'wool', name: 'Raw Wool (Oon)', price: 320, sellPrice: 360, category: 'produce', desc: 'Sheared sheep wool (Village 1× Rs.360 · City 1.5× Rs.540!)' },
  fruit: { id: 'fruit', name: 'Seasonal Fruit Pack', price: 200, sellPrice: 160, category: 'food', hunger: 26, thirst: 22, health: 12, desc: 'Fresh mangoes & apples (Village 1× · City 1.5×!)' },
  // Harvested Crop Bags (carry from Village Farm to Village Mandi or City Mandi for +50% profit!)
  crop_wheat: { id: 'crop_wheat', name: 'Wheat Bag (Gandum)', price: 950, sellPrice: 950, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_rice: { id: 'crop_rice', name: 'Rice Bag (Chawal)', price: 1250, sellPrice: 1250, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_corn: { id: 'crop_corn', name: 'Corn Bag (Makai)', price: 1120, sellPrice: 1120, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_potato: { id: 'crop_potato', name: 'Potato Crate (Aloo)', price: 820, sellPrice: 820, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_onion: { id: 'crop_onion', name: 'Onion Sack (Piyaz)', price: 780, sellPrice: 780, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_tomato: { id: 'crop_tomato', name: 'Tomato Crate (Tamatar)', price: 1050, sellPrice: 1050, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_chili: { id: 'crop_chili', name: 'Chili Sack (Mirch)', price: 980, sellPrice: 980, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_okra: { id: 'crop_okra', name: 'Okra Basket (Bhindi)', price: 880, sellPrice: 880, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_sugarcane: { id: 'crop_sugarcane', name: 'Sugarcane Bundle (Ganna)', price: 1680, sellPrice: 1680, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  crop_cotton: { id: 'crop_cotton', name: 'Cotton Bale (Kapas)', price: 1480, sellPrice: 1480, category: 'produce', desc: 'Sell at Village Mandi or +50% at City Mandi' },
  biryani: { id: 'biryani', name: 'Chicken Biryani', price: 280, category: 'food', hunger: 55, energy: 26, health: 8, desc: 'Hot desi karahi plate' },
  // Village Desi Dhaba Specials
  paratha: { id: 'paratha', name: 'Desi Paratha & Anda', price: 110, category: 'food', hunger: 38, energy: 20, desc: 'Fresh village tawa breakfast' },
  lassi: { id: 'lassi', name: 'Matka Lassi', price: 80, category: 'drink', thirst: 42, energy: 18, health: 6, desc: 'Cool Punjab sweet yogurt drink' },
  daal_roti: { id: 'daal_roti', name: 'Daal Makhni + Roti', price: 140, category: 'food', hunger: 44, energy: 18, health: 8, desc: 'Home-style desi dinner' },
  samosa: { id: 'samosa', name: 'Crispy Samosa (x2)', price: 70, category: 'food', hunger: 22, energy: 10, desc: 'Fresh spicy potato samosas' },
  // City Fast Food & Pizza Hub Specials
  zinger_burger: { id: 'zinger_burger', name: 'Zinger Burger', price: 480, category: 'food', hunger: 58, energy: 28, desc: 'Crispy fried chicken fillet burger' },
  beef_burger: { id: 'beef_burger', name: 'Smash Beef Burger', price: 620, category: 'food', hunger: 66, energy: 30, desc: 'Double cheese grilled beef burger' },
  tikka_pizza: { id: 'tikka_pizza', name: 'Chicken Tikka Pizza', price: 950, category: 'food', hunger: 75, energy: 34, desc: 'Medium cheesy BBQ tikka pizza' },
  large_pizza: { id: 'large_pizza', name: 'Large Supreme Pizza', price: 1550, category: 'food', hunger: 100, energy: 45, desc: 'Loaded city family pizza box' },
  crispy_fries: { id: 'crispy_fries', name: 'Masala Fries', price: 240, category: 'food', hunger: 28, energy: 12, desc: 'Golden crispy potato fries' },
  shawarma: { id: 'shawarma', name: 'Chicken Shawarma', price: 260, category: 'food', hunger: 40, energy: 18, desc: 'Loaded garlic mayo wrap' },
  cold_drink: { id: 'cold_drink', name: 'Chilled Cold Drink', price: 120, category: 'drink', thirst: 44, energy: 16, desc: 'Ice cold fizzy bottle' },
  ice_cream: { id: 'ice_cream', name: 'Ice Cream Cone', price: 190, category: 'food', hunger: 16, thirst: 14, energy: 18, desc: 'Sweet city dessert treat' },
  // City Super Mart Packaged Goods
  juice_pack: { id: 'juice_pack', name: 'Mango Juice Pack', price: 140, category: 'drink', thirst: 38, energy: 15, desc: 'Chilled TetraPak city juice' },
  chips: { id: 'chips', name: 'Crispy Chips Pack', price: 110, category: 'food', hunger: 20, energy: 10, desc: 'Modern packaged snack' },
  chocolate: { id: 'chocolate', name: 'Imported Chocolate', price: 260, category: 'food', hunger: 24, energy: 26, desc: 'Quick sweet energy boost' },
  energy_drink: { id: 'energy_drink', name: 'City Energy Drink', price: 320, category: 'drink', thirst: 26, energy: 45, sleep: 22, desc: 'Strong boost for long city shifts' },
  soap: { id: 'soap', name: 'Soap & Hygiene Kit', price: 150, category: 'hygiene', hygiene: 55, health: 6, desc: 'Fresh shower & grooming' },
  medicine: { id: 'medicine', name: 'First Aid & Tablets', price: 220, category: 'medicine', health: 48, energy: 12, desc: 'Restores health quickly' },
  wheat_seed: { id: 'wheat_seed', name: 'Wheat Seeds', price: 200, category: 'seed', desc: 'Classic Punjab crop' },
  fertilizer: { id: 'fertilizer', name: 'Urea Fertilizer', price: 250, category: 'fertilizer', desc: 'Boosts crop growth +40%' },
  petrol_can: { id: 'petrol_can', name: 'Petrol Can (5L)', price: 900, category: 'fuel', desc: 'Refuel any vehicle (+45%)' },
  fodder: { id: 'fodder', name: 'Cattle Fodder (Chara)', price: 180, category: 'produce', desc: 'Feed buffalo, cow, goat & sheep' },
  // New Desi & Modern Shop Items
  karahi_platter: { id: 'karahi_platter', name: 'Mutton Karahi Platter', price: 1150, category: 'food', hunger: 85, energy: 38, health: 14, desc: 'Special spicy Lahori karahi & naan' },
  dry_fruits: { id: 'dry_fruits', name: 'Dry Fruits Gift Pack', price: 680, category: 'food', hunger: 32, energy: 40, health: 18, desc: 'Almonds, walnuts & pistachios energy mix' },
  // Electronics store items
  mobile_phone: { id: 'mobile_phone', name: 'Android Smartphone', price: 14500, category: 'electronics', desc: 'Better job calls & offline GPS' },
  gold_watch: { id: 'gold_watch', name: 'Executive Gold Watch', price: 18500, category: 'electronics', desc: 'Classic luxury city wristwatch' },
  led_tv: { id: 'led_tv', name: '42" Smart LED TV', price: 24000, category: 'electronics', desc: 'Home living room entertainment' },
  washing_machine: { id: 'washing_machine', name: 'Washing Machine', price: 22000, category: 'electronics', desc: 'Daily hygiene boost when sleeping' },
  generator: { id: 'generator', name: 'Home Backup Generator', price: 32000, category: 'electronics', desc: 'Non-stop power during load-shedding' },
  laptop: { id: 'laptop', name: 'Core i7 Work Laptop', price: 36000, category: 'electronics', desc: 'Boosts office & showroom prestige' },
  fridge: { id: 'fridge', name: 'Inverter Refrigerator', price: 38000, category: 'electronics', desc: 'Keeps food & milk fresh daily' },
  solar_panel: { id: 'solar_panel', name: 'Solar Power Kit', price: 42000, category: 'electronics', desc: '24/7 home power & lower bills' },
  ac_unit: { id: 'ac_unit', name: '1.5 Ton Inverter AC', price: 48000, category: 'electronics', desc: 'Cool summer sleep & extra energy' },
  // Furniture store items
  bed_set: { id: 'bed_set', name: 'Wooden Bed & Mattress', price: 18000, category: 'furniture', desc: 'Faster Sleep & Energy recovery' },
  sofa_set: { id: 'sofa_set', name: '5-Seater Sofa Set', price: 26000, category: 'furniture', desc: 'Comfortable drawing room seating' },
  luxury_sofa: { id: 'luxury_sofa', name: 'Royal Velvet Sofa', price: 44000, category: 'furniture', desc: 'Grand drawing room centerpiece' },
  wardrobe: { id: 'wardrobe', name: 'Wooden Wardrobe', price: 14000, category: 'furniture', desc: 'Organize shalwar kameez & suits' },
  dining_table: { id: 'dining_table', name: 'Family Dining Table', price: 16500, category: 'furniture', desc: 'Warm home meals & decor' },
  carpet: { id: 'carpet', name: 'Lahori Carpet & Decor', price: 7500, category: 'furniture', desc: 'Classic Pakistani room finish' },
};

export const STORE_CATALOGS: Record<
  'grocery' | 'restaurant' | 'dhaba' | 'mart' | 'fast_food' | 'farm' | 'pharmacy' | 'pump' | 'electronics' | 'furniture',
  string[]
> = {
  grocery: ['roti', 'water', 'milk', 'eggs', 'sugar_oil', 'fruit', 'dry_fruits', 'soap', 'fodder', 'fertilizer'],
  dhaba: ['chai', 'roti', 'paratha', 'lassi', 'daal_roti', 'samosa', 'karahi_platter', 'water'],
  mart: ['bread', 'water', 'juice_pack', 'chips', 'chocolate', 'cold_drink', 'energy_drink', 'dry_fruits', 'milk', 'eggs', 'sugar_oil', 'soap', 'petrol_can'],
  fast_food: ['zinger_burger', 'beef_burger', 'tikka_pizza', 'large_pizza', 'crispy_fries', 'shawarma', 'cold_drink', 'ice_cream'],
  restaurant: ['roti', 'chai', 'water', 'biryani', 'karahi_platter', 'daal_roti', 'cold_drink', 'milk'],
  farm: ['wheat_seed', 'fertilizer', 'fodder', 'petrol_can'],
  pharmacy: ['medicine', 'soap', 'water'],
  pump: ['petrol_can', 'water', 'cold_drink'],
  electronics: ['mobile_phone', 'gold_watch', 'led_tv', 'washing_machine', 'generator', 'laptop', 'fridge', 'solar_panel', 'ac_unit'],
  furniture: ['carpet', 'wardrobe', 'dining_table', 'bed_set', 'sofa_set', 'luxury_sofa'],
};

export interface PropertyDef {
  id: string;
  name: string;
  location: EnvironmentId;
  buyPrice: number;
  upgradeBase: number;
  dailyRent: number; // passive rent if not active home!
  desc: string;
  mapX: number;
  mapZ: number;
}

export const PROPERTIES: PropertyDef[] = [
  // Village Properties (Baseline 1× Rent)
  { id: 'v_house_small', name: 'Village Mud Home', location: 'village', buyPrice: 0, upgradeBase: 8000, dailyRent: 250, desc: 'Your humble starter mohalla home', mapX: -24, mapZ: 22 },
  { id: 'v_house_brick', name: 'Pakka Brick House', location: 'village', buyPrice: 28000, upgradeBase: 14000, dailyRent: 700, desc: 'Spacious brick courtyard ghar', mapX: 0, mapZ: 22 },
  { id: 'v_house_haveli', name: 'Farmhouse Haveli', location: 'village', buyPrice: 68000, upgradeBase: 26000, dailyRent: 1600, desc: 'Grand Punjab estate with veranda', mapX: 24, mapZ: 22 },
  // City Properties (High Urban Rent — 1.5×+ vs Village!)
  { id: 'c_city_home', name: 'City Family Home', location: 'city', buyPrice: 22000, upgradeBase: 10000, dailyRent: 450, desc: 'Apna City ghar · 1.8× Village Mud Home rent', mapX: 40.5, mapZ: -3 },
  { id: 'c_johar_portion', name: 'Johar Town Portion', location: 'city', buyPrice: 36000, upgradeBase: 15000, dailyRent: 1050, desc: 'Clean 1-floor flat · 1.5× Brick House rent', mapX: 66.2, mapZ: -32 },
  { id: 'c_apt', name: 'Gulberg Apartment', location: 'city', buyPrice: 45000, upgradeBase: 18000, dailyRent: 1350, desc: 'Modern 2-bed urban flat (High City rent)', mapX: 36, mapZ: 12 },
  { id: 'c_house', name: 'Model Town House', location: 'city', buyPrice: 85000, upgradeBase: 32000, dailyRent: 2400, desc: 'Family kothi · 1.5× Village Haveli rent', mapX: 36, mapZ: -18 },
  { id: 'c_villa', name: 'DHA Luxury Villa', location: 'city', buyPrice: 160000, upgradeBase: 55000, dailyRent: 4800, desc: 'Prime luxury mansion & garage', mapX: 36, mapZ: -48 },
  { id: 'c_bahria_villa', name: 'Bahria Penthouse Villa', location: 'city', buyPrice: 195000, upgradeBase: 65000, dailyRent: 6800, desc: 'Top-tier city estate with massive rent', mapX: 39.5, mapZ: -68.5 },
];

export interface CropDef {
  id: string;
  name: string;
  urdu: string;
  season: 'Rabi' | 'Kharif' | 'All';
  seedPrice: number;
  sellPrice: number;
  growSpeed: number;
  colorHex: number;
  readyHex: number;
}

export const CROPS: CropDef[] = [
  { id: 'wheat', name: 'Wheat', urdu: 'Gandum', season: 'Rabi', seedPrice: 200, sellPrice: 950, growSpeed: 5.5, colorHex: 0x5c8234, readyHex: 0xc8a448 },
  { id: 'rice', name: 'Rice', urdu: 'Chawal', season: 'Kharif', seedPrice: 260, sellPrice: 1250, growSpeed: 4.5, colorHex: 0x4e8c46, readyHex: 0xd4be68 },
  { id: 'corn', name: 'Corn', urdu: 'Makai', season: 'Kharif', seedPrice: 240, sellPrice: 1120, growSpeed: 5.0, colorHex: 0x4f7f2f, readyHex: 0xdba938 },
  { id: 'potato', name: 'Potato', urdu: 'Aloo', season: 'Rabi', seedPrice: 180, sellPrice: 820, growSpeed: 6.2, colorHex: 0x467332, readyHex: 0x9d7a47 },
  { id: 'onion', name: 'Onion', urdu: 'Piyaz', season: 'Rabi', seedPrice: 170, sellPrice: 780, growSpeed: 6.4, colorHex: 0x4a7b42, readyHex: 0xa36459 },
  { id: 'tomato', name: 'Tomato', urdu: 'Tamatar', season: 'All', seedPrice: 220, sellPrice: 1050, growSpeed: 5.8, colorHex: 0x457830, readyHex: 0xb8382c },
  { id: 'chili', name: 'Chili', urdu: 'Mirch', season: 'Kharif', seedPrice: 210, sellPrice: 980, growSpeed: 5.9, colorHex: 0x417a2e, readyHex: 0xc42d27 },
  { id: 'okra', name: 'Okra', urdu: 'Bhindi', season: 'Kharif', seedPrice: 190, sellPrice: 880, growSpeed: 6.1, colorHex: 0x4c8a3a, readyHex: 0x6ea644 },
  { id: 'sugarcane', name: 'Sugarcane', urdu: 'Ganna', season: 'Kharif', seedPrice: 360, sellPrice: 1680, growSpeed: 3.8, colorHex: 0x628c38, readyHex: 0x9eb856 },
  { id: 'cotton', name: 'Cotton', urdu: 'Kapas', season: 'Kharif', seedPrice: 320, sellPrice: 1480, growSpeed: 4.1, colorHex: 0x4a7038, readyHex: 0xe6e4dc },
];

export interface FarmMachineryDef {
  id: 'trolley' | 'cultivator' | 'seeder' | 'tubewell' | 'harvester';
  name: string;
  price: number;
  bonusLabel: string;
}

export const FARM_MACHINERY: FarmMachineryDef[] = [
  { id: 'cultivator', name: 'Cultivator & Plough', price: 8500, bonusLabel: '+15% Harvest Value' },
  { id: 'seeder', name: 'Automatic Seeder', price: 12000, bonusLabel: '+20% Growth Speed' },
  { id: 'tubewell', name: 'Water Tube-Well', price: 15000, bonusLabel: 'Auto-Irrigate Crops' },
  { id: 'trolley', name: 'Tractor Trolley', price: 18500, bonusLabel: '+25% Harvest Value' },
  { id: 'harvester', name: 'Combine Harvester', price: 42000, bonusLabel: '+45% Harvest Value' },
];

export interface ExtendedOutfit {
  id: string;
  label: string;
  price: number;
  kameez: string;
  shalwar: string;
  trim: string;
  desc: string;
}

export const ALL_OUTFITS: ExtendedOutfit[] = [
  { id: 'ivory', label: 'Ivory Cotton', price: 0, kameez: '#dcd6c8', shalwar: '#d5cfbf', trim: '#c4bba6', desc: 'Everyday village shalwar kameez' },
  { id: 'slate', label: 'Slate Blue', price: 1200, kameez: '#566b7d', shalwar: '#4b5d6c', trim: '#3f4e5b', desc: 'Crisp tailored cotton suit' },
  { id: 'olive', label: 'Olive Green', price: 1400, kameez: '#5f6b56', shalwar: '#525d4a', trim: '#434d3c', desc: 'Outdoor field & city wear' },
  { id: 'charcoal', label: 'Charcoal Classic', price: 1600, kameez: '#3c4046', shalwar: '#33363b', trim: '#282b2f', desc: 'Smart modern city kurta' },
  { id: 'sand', label: 'Warm Sand', price: 1300, kameez: '#b8a48b', shalwar: '#ad9980', trim: '#948169', desc: 'Summer lawn cotton set' },
  { id: 'maroon', label: 'Maroon Festive', price: 2200, kameez: '#6c2e32', shalwar: '#2f2d2c', trim: '#522024', desc: 'Eid & wedding kurta pajama' },
  { id: 'navy', label: 'Navy Formal', price: 2800, kameez: '#26384d', shalwar: '#1e2c3d', trim: '#182330', desc: 'Executive showroom attire' },
];

export interface HairStyleOption {
  id: HairStyleId;
  label: string;
  price: number;
  desc: string;
}

export const HAIR_STYLES: HairStyleOption[] = [
  { id: 'classic', label: 'Classic + Beard', price: 120, desc: 'Full wavy hair & groomed beard' },
  { id: 'trimmed', label: 'Clean Trim', price: 180, desc: 'Neat Pakistani salon trim' },
  { id: 'short', label: 'Short Clean Shave', price: 150, desc: 'Fresh short cut, clean shave' },
  { id: 'fade', label: 'Modern Fade', price: 250, desc: 'Sharp city fade & shaped beard' },
];

export type AnimalId = 'buffalo' | 'cow' | 'goat' | 'sheep' | 'hens';

export interface AnimalDef {
  id: AnimalId;
  name: string;
  price: number;
  sellPrice: number;
  produceLabel: string;
  produceItem: 'milk' | 'goat_milk' | 'eggs' | 'wool';
  produceYield: number;
}

export const ANIMALS: AnimalDef[] = [
  { id: 'hens', name: 'Desi Hens (x4)', price: 2400, sellPrice: 1800, produceLabel: 'Eggs', produceItem: 'eggs', produceYield: 1 },
  { id: 'goat', name: 'Goat (Bakri)', price: 8500, sellPrice: 6800, produceLabel: 'Goat Milk', produceItem: 'goat_milk', produceYield: 2 },
  { id: 'sheep', name: 'Sheep (Bhera)', price: 11000, sellPrice: 8800, produceLabel: 'Wool', produceItem: 'wool', produceYield: 1 },
  { id: 'cow', name: 'Cow (Gai)', price: 28000, sellPrice: 22000, produceLabel: 'Milk', produceItem: 'milk', produceYield: 3 },
  { id: 'buffalo', name: 'Buffalo (Bhains)', price: 42000, sellPrice: 34000, produceLabel: 'Milk', produceItem: 'milk', produceYield: 4 },
];

export interface JobDef {
  id: string;
  title: string;
  location: EnvironmentId;
  pay: number;
  energyCost: number;
  hungerCost: number;
  desc: string;
}

/** Distinct Village Jobs vs City Jobs — tuned with strong payouts so buying upgrades feels rewarding */
export const JOBS: JobDef[] = [
  { id: 'farm_helper', title: 'Farm Helper Shift', location: 'village', pay: 1100, energyCost: 16, hungerCost: 10, desc: 'Watering & harvesting fields' },
  { id: 'tubewell_op', title: 'Tube-Well Operator', location: 'village', pay: 1300, energyCost: 15, hungerCost: 9, desc: 'Manage canal irrigation pump' },
  { id: 'dairy_helper', title: 'Dairy & Milk Delivery', location: 'village', pay: 1450, energyCost: 17, hungerCost: 11, desc: 'Morning village milk route' },
  { id: 'post_rider', title: 'Postman / Courier Rider', location: 'village', pay: 1650, energyCost: 18, hungerCost: 11, desc: 'Bike par village khat & parcels dein' },
  { id: 'construction', title: 'Brickwork Mazdoor', location: 'village', pay: 1800, energyCost: 22, hungerCost: 14, desc: 'Village house plastering' },
  { id: 'workshop_helper', title: 'Auto Workshop Helper', location: 'city', pay: 2200, energyCost: 20, hungerCost: 12, desc: 'Tyre changes & oil service' },
  { id: 'shop_clerk', title: 'Mall Shop Assistant', location: 'city', pay: 2600, energyCost: 18, hungerCost: 11, desc: 'Assist customers & shelves' },
  { id: 'delivery_rider', title: 'Food Delivery Rider', location: 'city', pay: 3200, energyCost: 22, hungerCost: 14, desc: 'Honda 70 par food parcels deliver karein' },
  { id: 'rickshaw_run', title: 'City Taxi Driver', location: 'city', pay: 3800, energyCost: 23, hungerCost: 15, desc: 'Yellow Taxi par sawariyan pick & drop karein' },
  { id: 'security_patrol', title: 'Night Security Patrol', location: 'city', pay: 4100, energyCost: 21, hungerCost: 12, desc: 'Bank, tower & market night guard patrol' },
  { id: 'showroom_agent', title: 'Showroom Sales Agent', location: 'city', pay: 4600, energyCost: 20, hungerCost: 12, desc: 'Close used & new car deals' },
  { id: 'vip_taxi', title: 'VIP Taxi / Careem Driver', location: 'city', pay: 5200, energyCost: 20, hungerCost: 13, desc: 'Taxi par 3 VIP sawariyan drop karein' },
  { id: 'office_clerk', title: 'City Tower Accounts', location: 'city', pay: 5400, energyCost: 22, hungerCost: 13, desc: 'Corporate desk job at plaza' },
];

export interface VehicleCatalogItem {
  id: string;
  name: string;
  type: 'bike' | 'rickshaw' | 'tractor' | 'car';
  price: number;
  desc: string;
}

export const VEHICLE_CATALOG: VehicleCatalogItem[] = GLB_VEHICLE_SPECS.map((v) => ({
  id: v.id,
  name: v.name,
  type: v.physicsType,
  price: v.price,
  desc: v.desc,
}));

export interface ShowroomCarListing {
  id: string;
  modelId?: string;
  name: string;
  year: number;
  isUsed: boolean;
  buyPrice: number;
  condition: number;
  clean: boolean;
  repairedAtGarage?: boolean;
  askPrice: number;
  colorHex?: number;
}

/** Separate USED CAR AUCTION YARD — buy low (real GLB fleet), repair at Garage, sell at 2× DOUBLE price! */
export const USED_CAR_AUCTION: Omit<ShowroomCarListing, 'id' | 'askPrice'>[] = [
  { modelId: 'honda_70', name: 'Honda 70 Bike (Used)', year: 2019, isUsed: true, buyPrice: 8500, condition: 58, clean: false, colorHex: 0x8f2222 },
  { modelId: 'hatchback', name: 'Hatchback (Used)', year: 2018, isUsed: true, buyPrice: 16500, condition: 56, clean: false, colorHex: 0x8e959c },
  { modelId: 'extra_car', name: 'CAR Model (Used)', year: 2019, isUsed: true, buyPrice: 21500, condition: 62, clean: false, colorHex: 0x3b4d63 },
  { modelId: 'taxi', name: 'Taxi (Used)', year: 2017, isUsed: true, buyPrice: 24000, condition: 55, clean: false, colorHex: 0xeab308 },
  { modelId: 'sedan_car', name: 'Sedan Car (Used)', year: 2020, isUsed: true, buyPrice: 29500, condition: 60, clean: false, colorHex: 0x6b2528 },
  { modelId: 'tractor', name: 'Tractor (Used)', year: 2016, isUsed: true, buyPrice: 32000, condition: 54, clean: false, colorHex: 0xa42822 },
];

/** Separate NEW CAR DEALERSHIP LOT — brand new 2025 GLB showroom stock with high profit margin */
export const NEW_CAR_MARKET: Omit<ShowroomCarListing, 'id' | 'askPrice'>[] = [
  { modelId: 'ybr_125', name: 'YBR 125 Bike (New)', year: 2025, isUsed: false, buyPrice: 24000, condition: 100, clean: true, colorHex: 0x1d4d82 },
  { modelId: 'sedan_car', name: 'Sedan Car (New)', year: 2025, isUsed: false, buyPrice: 44000, condition: 100, clean: true, colorHex: 0xe5e7eb },
  { modelId: 'suv', name: 'SUV (New)', year: 2025, isUsed: false, buyPrice: 68000, condition: 100, clean: true, colorHex: 0x374151 },
  { modelId: 'dodge_charger', name: 'Dodge Charger (New)', year: 2025, isUsed: false, buyPrice: 92000, condition: 100, clean: true, colorHex: 0x991b1b },
  { modelId: 'range_rover', name: 'Range Rover (New)', year: 2025, isUsed: false, buyPrice: 108000, condition: 100, clean: true, colorHex: 0x1f2937 },
  { modelId: 'nissan_gtr', name: 'Nissan GTR (New)', year: 2025, isUsed: false, buyPrice: 125000, condition: 100, clean: true, colorHex: 0xf8fafc },
  { modelId: 'bus', name: 'Bus (New)', year: 2025, isUsed: false, buyPrice: 98000, condition: 100, clean: true, colorHex: 0x0284c7 },
];

/** Walk-in NPC customers selling their personal GLB vehicles TO your showroom */
export const CUSTOMER_TRADE_INS: Array<{ seller: string; car: Omit<ShowroomCarListing, 'id' | 'askPrice'> }> = [
  { seller: 'Tariq Bhai', car: { modelId: 'hatchback', name: 'Hatchback (2019)', year: 2019, isUsed: true, buyPrice: 15500, condition: 64, clean: false, colorHex: 0x3b4048 } },
  { seller: 'Bilal Ahmed', car: { modelId: 'taxi', name: 'Taxi (2020)', year: 2020, isUsed: true, buyPrice: 22500, condition: 68, clean: false, colorHex: 0xeab308 } },
  { seller: 'Hamza Khan', car: { modelId: 'sedan_car', name: 'Sedan Car (2022)', year: 2022, isUsed: true, buyPrice: 29000, condition: 74, clean: false, colorHex: 0xa63a35 } },
  { seller: 'Salman Malik', car: { modelId: 'suv', name: 'SUV (2021)', year: 2021, isUsed: true, buyPrice: 44000, condition: 70, clean: false, colorHex: 0xd1d5db } },
  { seller: 'Usman Shah', car: { modelId: 'dodge_charger', name: 'Dodge Charger (2020)', year: 2020, isUsed: true, buyPrice: 54000, condition: 66, clean: false, colorHex: 0x7f1d1d } },
];

/** Backwards-compat combined view if referenced */
export const USED_CAR_MARKET: Omit<ShowroomCarListing, 'id' | 'askPrice'>[] = [...USED_CAR_AUCTION, ...NEW_CAR_MARKET];

export interface MissionDef {
  id: string;
  title: string;
  desc: string;
  reward: number;
  target: number;
  env: EnvironmentId;
  mapX: number;
  mapZ: number;
  mapLabel: string;
}

export const MISSIONS: MissionDef[] = [
  { id: 'm_harvest', title: 'Khet Master (First Harvest)', desc: 'Apne khet se 2 crops harvest karein', reward: 12000, target: 2, env: 'village', mapX: -10.4, mapZ: -1.8, mapLabel: 'Khet #1' },
  { id: 'm_dairy', title: 'Dairy & Mandi Express', desc: '3 Milk, Egg ya Wool bags Mandi/Shop par sell karein', reward: 15000, target: 3, env: 'city', mapX: 39.5, mapZ: -33, mapLabel: 'City Dairy Market' },
  { id: 'm_jobs', title: 'City & Village Hustler', desc: 'Kisi bhi NPC site par 2 jobs complete karein', reward: 18000, target: 2, env: 'city', mapX: 13.6, mapZ: -34, mapLabel: 'City Tower Job' },
  { id: 'm_used_flip', title: 'Used Car 2× Flipper', desc: 'Used Car Yard se car buy → Garage repair → Showroom mein 2× sell karein', reward: 35000, target: 1, env: 'city', mapX: -44, mapZ: 40, mapLabel: 'Used Car Auction Yard' },
  { id: 'm_new_dealer', title: 'New Car Dealership Run', desc: 'New Car Lot se 1 brand new car showroom ke liye buy karein', reward: 30000, target: 1, env: 'city', mapX: -44, mapZ: 27, mapLabel: 'New Car Dealership' },
  { id: 'm_showroom_boss', title: 'Khan Autos Showroom Boss', desc: 'Showroom par 2 cars sell karein (buy/sell business)', reward: 45000, target: 2, env: 'city', mapX: -40, mapZ: -18, mapLabel: 'Khan Autos Showroom' },
  { id: 'm_garage_ustad', title: 'Ustad Garage Pro', desc: 'Repair Garage buy karein aur 3 repair/mechanic tasks complete karein', reward: 40000, target: 3, env: 'city', mapX: -40, mapZ: -34, mapLabel: 'Ustad Auto Garage' },
  { id: 'm_tycoon', title: 'Property & Estate Tycoon', desc: 'Village & City mein total 3 ghar/properties buy karein', reward: 120000, target: 3, env: 'city', mapX: 36, mapZ: -18, mapLabel: 'Model Town House' },
];

/** Real-life hourly salary strictly in Pakistani PKR: Rs. 1,000/hr for Showroom Manager & Garage Mechanic */
export const STAFF_WAGE_PKR_PER_HOUR = 1000;
/** Real-life hourly salary strictly in Pakistani PKR: Rs. 500/hr for Khet (Farm) Helper NPC */
export const FARM_HELPER_WAGE_PKR_PER_HOUR = 500;
/** Real-life hourly gross earnings generated for you by Manager/Mechanic (minus Rs. 1,000/hr salary!) */
export const MANAGER_REVENUE_RS_PER_HOUR = 18000;
export const MECHANIC_REVENUE_RS_PER_HOUR = 14000;

export type FarmStage = 'empty' | 'plowed' | 'planted' | 'watered' | 'ready';

export interface FarmPlotState {
  owned: boolean;
  price: number;
  label: string;
  stage: FarmStage;
  crop: string;
  growth: number;
}

export const DEFAULT_FARM_PLOTS: FarmPlotState[] = [
  { owned: true, price: 0, label: 'Khet #1 (Apna)', stage: 'empty', crop: 'wheat', growth: 0 },
  { owned: false, price: 12000, label: 'Khet #2 (West)', stage: 'empty', crop: 'rice', growth: 0 },
  { owned: false, price: 18000, label: 'Khet #3 (Canal)', stage: 'empty', crop: 'corn', growth: 0 },
  { owned: false, price: 26000, label: 'Khet #4 (Estate)', stage: 'empty', crop: 'sugarcane', growth: 0 },
];

export interface LedgerEntry {
  day: number;
  label: string;
  amount: number;
}

export interface SaveState {
  cash: number;
  bank: number;
  day: number;
  hunger: number;
  thirst: number;
  energy: number;
  sleep: number;
  hygiene: number;
  health: number;
  inventory: Record<string, number>;
  homePantry: Record<string, number>;
  ownedFurniture: string[];
  ownedOutfits: string[];
  equippedOutfit: string;
  hairStyle: HairStyleId;
  // Farming (4 individual physical plots!)
  farmStage: FarmStage;
  farmCrop: string;
  farmGrowth: number;
  farmPlots: FarmPlotState[];
  extraPlotOwned: boolean;
  ownedMachinery: string[];
  workerHired: boolean;
  farmHelperLastPayMs: number;
  wheatHarvested: number;
  // Livestock & Dairy (separate cow/buffalo milk, goat/sheep, hens/eggs!)
  livestock: Record<AnimalId, number>;
  dairyFed: number;
  dairyClean: number;
  dairyHealth: number;
  dairyReady: number;
  shedLevel: number;
  // Showroom & Repair Garage businesses
  ownedVehicles: string[];
  showroomOwned: boolean;
  showroomLevel: number;
  showroomStaff: number;
  showroomManagerHired: boolean;
  showroomManagerLastPayMs: number;
  showroomManagerEarned: number;
  showroomStock: ShowroomCarListing[];
  showroomSales: number;
  showroomProfit: number;
  garageOwned: boolean;
  garageLevel: number;
  garageMechanics: number;
  garageMechanicHired: boolean;
  garageMechanicLastPayMs: number;
  garageMechanicEarned: number;
  garageJobsDone: number;
  vehicleCondition: number;
  // Final Missions & Progress Counters
  missionsCompleted: string[];
  jobsDoneCount: number;
  dairySoldCount: number;
  usedCarsFlipped: number;
  newCarsBought: number;
  customerTradeIns: number;
  // Multi-property ownership (Village + City)
  ownedProperties: Record<string, number>; // propertyId -> level (1..3)
  activePropertyId: string;
  totalEarned: number;
  transactions: LedgerEntry[];
  favourites: string[];
  weather: WeatherMode;
  autoCycle: boolean;
}

export const DEFAULT_SAVE: SaveState = {
  cash: 15000,
  bank: 5000,
  day: 1,
  hunger: 88,
  thirst: 86,
  energy: 92,
  sleep: 90,
  hygiene: 90,
  health: 100,
  inventory: { roti: 2, water: 2, fodder: 1 },
  homePantry: { roti: 2, milk: 1, sugar_oil: 1 },
  ownedFurniture: [],
  ownedOutfits: ['ivory'],
  equippedOutfit: 'ivory',
  hairStyle: 'classic',
  farmStage: 'empty',
  farmCrop: 'wheat',
  farmGrowth: 0,
  farmPlots: DEFAULT_FARM_PLOTS.map((p) => ({ ...p })),
  extraPlotOwned: false,
  ownedMachinery: [],
  workerHired: false,
  farmHelperLastPayMs: 0,
  wheatHarvested: 0,
  livestock: { buffalo: 0, cow: 1, goat: 0, sheep: 0, hens: 1 },
  dairyFed: 80,
  dairyClean: 86,
  dairyHealth: 95,
  dairyReady: 55,
  shedLevel: 1,
  ownedVehicles: ['honda_70'],
  showroomOwned: false,
  showroomLevel: 1,
  showroomStaff: 0,
  showroomManagerHired: false,
  showroomManagerLastPayMs: 0,
  showroomManagerEarned: 0,
  showroomStock: [],
  showroomSales: 0,
  showroomProfit: 0,
  garageOwned: false,
  garageLevel: 1,
  garageMechanics: 0,
  garageMechanicHired: false,
  garageMechanicLastPayMs: 0,
  garageMechanicEarned: 0,
  garageJobsDone: 0,
  vehicleCondition: 92,
  missionsCompleted: [],
  jobsDoneCount: 0,
  dairySoldCount: 0,
  usedCarsFlipped: 0,
  newCarsBought: 0,
  customerTradeIns: 0,
  ownedProperties: { v_house_small: 1 },
  activePropertyId: 'v_house_small',
  totalEarned: 0,
  transactions: [{ day: 1, label: 'Starter Savings', amount: 15000 }],
  favourites: ['v_farm', 'v_dairy', 'v_house_small'],
  weather: 'clear',
  autoCycle: false,
};

const SAVE_KEY = 'pak_life_sim_save_v1';

export function cloneDefaultSave(): SaveState {
  return {
    ...DEFAULT_SAVE,
    inventory: { ...DEFAULT_SAVE.inventory },
    homePantry: { ...DEFAULT_SAVE.homePantry },
    farmPlots: DEFAULT_FARM_PLOTS.map((p) => ({ ...p })),
    ownedFurniture: [],
    ownedMachinery: [],
    ownedOutfits: [...DEFAULT_SAVE.ownedOutfits],
    livestock: { ...DEFAULT_SAVE.livestock },
    ownedVehicles: [...DEFAULT_SAVE.ownedVehicles],
    showroomStock: [],
    missionsCompleted: [],
    ownedProperties: { ...DEFAULT_SAVE.ownedProperties },
    transactions: [...DEFAULT_SAVE.transactions],
    favourites: [...DEFAULT_SAVE.favourites],
  };
}

function normalizeSaveObject(parsed: Partial<SaveState>): SaveState {
  const loadedPlots: FarmPlotState[] =
    Array.isArray(parsed.farmPlots) && parsed.farmPlots.length === 4
      ? parsed.farmPlots.map((p, idx) => ({ ...DEFAULT_FARM_PLOTS[idx], ...p }))
      : DEFAULT_FARM_PLOTS.map((p, idx) =>
          idx === 0
            ? {
                ...p,
                stage: parsed.farmStage ?? 'empty',
                crop: parsed.farmCrop ?? 'wheat',
                growth: typeof parsed.farmGrowth === 'number' ? parsed.farmGrowth : 0,
              }
            : idx === 1 && parsed.extraPlotOwned
            ? { ...p, owned: true }
            : { ...p },
        );
  return {
    ...DEFAULT_SAVE,
    ...parsed,
    inventory: { ...DEFAULT_SAVE.inventory, ...(parsed.inventory ?? {}) },
    homePantry:
      parsed.homePantry && typeof parsed.homePantry === 'object'
        ? { ...parsed.homePantry }
        : { ...DEFAULT_SAVE.homePantry },
    farmPlots: loadedPlots,
    ownedFurniture: Array.isArray(parsed.ownedFurniture) ? parsed.ownedFurniture : [],
    ownedMachinery: Array.isArray(parsed.ownedMachinery) ? parsed.ownedMachinery : [],
    ownedOutfits:
      Array.isArray(parsed.ownedOutfits) && parsed.ownedOutfits.length > 0
        ? Array.from(new Set(['ivory', ...parsed.ownedOutfits]))
        : ['ivory'],
    livestock: {
      ...DEFAULT_SAVE.livestock,
      ...(parsed.livestock ?? {}),
      sheep: typeof parsed.livestock?.sheep === 'number' ? parsed.livestock.sheep : 0,
    },
    ownedVehicles:
      Array.isArray(parsed.ownedVehicles) && parsed.ownedVehicles.length > 0
        ? Array.from(new Set(['honda_70', ...parsed.ownedVehicles]))
        : ['honda_70'],
    ownedProperties:
      parsed.ownedProperties && typeof parsed.ownedProperties === 'object'
        ? { v_house_small: 1, ...parsed.ownedProperties }
        : { v_house_small: 1 },
    activePropertyId:
      typeof parsed.activePropertyId === 'string' && parsed.activePropertyId
        ? parsed.activePropertyId
        : 'v_house_small',
    showroomStock: Array.isArray(parsed.showroomStock) ? parsed.showroomStock : [],
    missionsCompleted: Array.isArray(parsed.missionsCompleted) ? parsed.missionsCompleted : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions.slice(0, 14) : [...DEFAULT_SAVE.transactions],
    favourites: Array.isArray(parsed.favourites) ? parsed.favourites : [...DEFAULT_SAVE.favourites],
  };
}

export function loadSaveState(): SaveState {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return cloneDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return normalizeSaveObject(parsed);
  } catch {
    return cloneDefaultSave();
  }
}

const BACKUP_PREFIX = 'PAKLIFESIM_BACKUP_V1:';

export function exportSaveBackup(state: SaveState): string {
  return BACKUP_PREFIX + JSON.stringify(state);
}

export function parseSaveBackup(input: string): SaveState | null {
  try {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const jsonPart = trimmed.startsWith(BACKUP_PREFIX)
      ? trimmed.slice(BACKUP_PREFIX.length).trim()
      : trimmed;
    const parsed = JSON.parse(jsonPart) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Partial<SaveState>;
    if (typeof obj.cash !== 'number' || !Number.isFinite(obj.cash)) return null;
    if (typeof obj.day !== 'number' || !Number.isFinite(obj.day)) return null;
    return normalizeSaveObject(obj);
  } catch {
    return null;
  }
}

export function addLedger(state: SaveState, label: string, amount: number): LedgerEntry[] {
  return [{ day: state.day, label, amount }, ...state.transactions].slice(0, 14);
}

export function writeSaveState(state: SaveState): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export interface NearbyInteraction {
  id: string;
  kind:
    | 'shop'
    | 'vehicle'
    | 'farm'
    | 'farm_plot'
    | 'home'
    | 'home_kitchen'
    | 'home_nalka'
    | 'home_bed'
    | 'home_bath'
    | 'home_wardrobe'
    | 'home_tv'
    | 'water'
    | 'travel'
    | 'dairy'
    | 'milk_point'
    | 'egg_nest'
    | 'goat_pen'
    | 'dairy_shop'
    | 'mandi'
    | 'showroom'
    | 'new_car_market'
    | 'used_car_market'
    | 'garage'
    | 'jobs'
    | 'bank'
    | 'property';
  label: string;
  shopType?: ShopCategory;
  vehicleId?: string;
  propertyId?: string;
  plotIndex?: number;
  jobId?: string;
  targetEnv?: EnvironmentId;
  distance: number;
}

export interface MapMarker {
  id: string;
  label: string;
  x: number;
  z: number;
  kind: 'shop' | 'outfit' | 'farm' | 'home' | 'property' | 'vehicle' | 'water' | 'travel' | 'dairy' | 'dairy_shop' | 'mandi' | 'showroom' | 'new_car_market' | 'used_car_market' | 'garage' | 'jobs';
  jobId?: string;
}

export const VILLAGE_MARKERS: MapMarker[] = [
  { id: 'v_grocery', label: 'Choudhry Karyana (Village Store)', x: -5.2, z: -8.5, kind: 'shop' },
  { id: 'v_chai', label: 'Kisan Chai & Paratha Dhaba', x: 29, z: -7.2, kind: 'shop' },
  { id: 'v_tailor', label: 'Desi Tailor & Outfits (SW)', x: -44, z: 18.8, kind: 'outfit' },
  { id: 'v_barber', label: 'Hafiz Barber & Salon (Canal)', x: 48, z: 18.8, kind: 'shop' },
  { id: 'v_bhu', label: 'Govt. BHU Clinic / Hospital', x: 28, z: -37.2, kind: 'shop' },
  { id: 'v_pharmacy', label: 'Al-Shifa Medical (Health Block)', x: 41, z: -37.2, kind: 'shop' },
  { id: 'v_pump', label: 'Pakistan Petrol Pump (N Hwy)', x: 20, z: -68.5, kind: 'shop' },
  { id: 'v_pump_water', label: 'Chowk Hand Pump (Water)', x: -4.0, z: -2.6, kind: 'water' },
  { id: 'v_tubewell', label: 'Job: Tube-Well Operator', x: -48, z: 25.5, kind: 'jobs', jobId: 'tubewell_op' },
  { id: 'v_home', label: 'Chowk Charpai Rest', x: 5.1, z: -1.6, kind: 'home' },
  { id: 'v_masjid', label: 'Jamia Masjid Courtyard', x: 16, z: -49.5, kind: 'home' },
  // 4 Separate Individual Farm Plots (walk inside each Khet!)
  { id: 'v_plot_0', label: 'Khet #1 (Apna Plot)', x: -10.4, z: -1.8, kind: 'farm' },
  { id: 'v_plot_1', label: 'Khet #2 (Buyable)', x: -19.8, z: -1.8, kind: 'farm' },
  { id: 'v_plot_2', label: 'Khet #3 (Buyable)', x: -10.4, z: 6.2, kind: 'farm' },
  { id: 'v_plot_3', label: 'Khet #4 (Buyable)', x: -19.8, z: 6.2, kind: 'farm' },
  // Separate Animal Zones (Dairy Milk, Goat/Sheep, Poultry Eggs!)
  { id: 'v_dairy', label: 'Dairy Cows & Buffaloes', x: 10.4, z: -2.0, kind: 'dairy' },
  { id: 'v_milk_point', label: 'Milk Bucket (Doodh Pickup)', x: 13.8, z: -1.4, kind: 'dairy' },
  { id: 'v_goat_pen', label: 'Goat & Sheep Pen (Bakri)', x: 10.4, z: 6.4, kind: 'dairy' },
  { id: 'v_egg_nest', label: 'Poultry Coop & Eggs (Murghi)', x: 19.2, z: 5.6, kind: 'dairy' },
  { id: 'v_mandi', label: 'Village Ghalla & Sabzi Mandi', x: -24, z: -8.2, kind: 'mandi' },
  // Physical NPC Job Sites
  { id: 'v_chakki', label: 'Job: Chakki & Farm Helper', x: -46, z: -8.2, kind: 'jobs', jobId: 'farm_helper' },
  { id: 'v_godown', label: 'Job: Brickwork & Godown Mazdoor', x: -68.5, z: -46, kind: 'jobs', jobId: 'construction' },
  { id: 'v_dairy_job', label: 'Job: Dairy & Milk Delivery', x: 41, z: -10.0, kind: 'jobs', jobId: 'dairy_helper' },
  { id: 'v_post_job', label: 'Job: Postman / Courier Rider', x: 5.6, z: -26, kind: 'jobs', jobId: 'post_rider' },
  { id: 'v_dairy_shop', label: 'Village Milk & Egg Shop', x: 41, z: -8.2, kind: 'dairy_shop' },
  { id: 'v_workshop', label: 'Kisan Auto Workshop (Repair)', x: -68.5, z: 16, kind: 'garage' },
  { id: 'v_agency', label: 'Kisan Motors (Bike/Tractor/Car)', x: -46, z: 57.5, kind: 'showroom' },
  { id: 'v_dhaba', label: 'Highway Dhaba & Chai Dera', x: 46, z: 57.5, kind: 'shop' },
  { id: 'v_bus_adda', label: 'Village Bus Adda (to City)', x: 70.2, z: -20, kind: 'travel' },
  { id: 'v_house_small', label: 'Apna Ghar (Open Rooms & Nalka)', x: -24, z: 26.5, kind: 'property' },
  { id: 'v_house_brick', label: 'Pakka Brick House', x: 0, z: 24.5, kind: 'property' },
  { id: 'v_house_haveli', label: 'Farmhouse Haveli', x: 24, z: 24.5, kind: 'property' },
  { id: 'v_travel', label: 'GT Road → City', x: 0, z: -42, kind: 'travel' },
];

export const CITY_MARKERS: MapMarker[] = [
  // Central Downtown Boulevard
  { id: 'c_electronics', label: 'Lahore Electronics', x: -13.6, z: -2, kind: 'shop' },
  { id: 'c_fastfood', label: 'Urban Burger & Pizza Hub', x: -13.6, z: 12, kind: 'shop' },
  { id: 'c_biryani', label: 'Bismillah Biryani & Karahi', x: 13.6, z: 12, kind: 'shop' },
  { id: 'c_bank', label: 'Indus Bank Branch', x: 13.6, z: -3, kind: 'shop' },
  { id: 'c_security_job', label: 'Job: Night Security Patrol', x: -13.6, z: -32, kind: 'jobs', jobId: 'security_patrol' },
  { id: 'c_jobs', label: 'Job: Tower Accounts Clerk', x: 13.6, z: -34, kind: 'jobs', jobId: 'office_clerk' },
  { id: 'c_vip_taxi', label: 'Job: VIP Taxi / Careem Driver', x: 13.6, z: -50, kind: 'jobs', jobId: 'vip_taxi' },
  { id: 'c_mandi', label: 'City Wholesale Mandi (+50%)', x: -17, z: 21.5, kind: 'mandi' },
  // West Auto, Furniture & Industrial Logistics Districts
  { id: 'c_furniture', label: 'Home Furniture Mall', x: -30, z: 4, kind: 'shop' },
  { id: 'c_showroom', label: 'Khan Autos Showroom (Open Buy/Sell)', x: -41, z: -18, kind: 'showroom' },
  { id: 'c_showroom_job', label: 'Job: Showroom Sales Agent', x: -32, z: -15, kind: 'jobs', jobId: 'showroom_agent' },
  { id: 'c_garage', label: 'Ustad Car Repair Garage (Open)', x: -41, z: -34, kind: 'garage' },
  { id: 'c_workshop_job', label: 'Job: Auto Workshop Helper', x: -33, z: -32, kind: 'jobs', jobId: 'workshop_helper' },
  { id: 'c_new_cars', label: 'New Car Dealership Lot', x: -44, z: 27, kind: 'new_car_market' },
  { id: 'c_used_cars', label: 'Used Car Auction Yard (2× Flip)', x: -44, z: 40, kind: 'used_car_market' },
  { id: 'c_logistics', label: 'Job: Food Delivery Rider Hub', x: -67.5, z: -2, kind: 'jobs', jobId: 'delivery_rider' },
  // East Residential, Dairy Market & Outer Fashion District (1.5×+ High Rent Homes!)
  { id: 'c_city_home', label: 'City Family Home (Apna City Ghar)', x: 40.5, z: -3, kind: 'property' },
  { id: 'c_johar_portion', label: 'Johar Town Portion (1.5× Rent)', x: 66.2, z: -32, kind: 'property' },
  { id: 'c_apt', label: 'Gulberg Apartment', x: 36, z: 12, kind: 'property' },
  { id: 'c_house', label: 'Model Town House (1.5× Rent)', x: 36, z: -18, kind: 'property' },
  { id: 'c_dairy_shop', label: 'City Milk & Egg Market (+50%)', x: 39.5, z: -33, kind: 'dairy_shop' },
  { id: 'c_villa', label: 'DHA Luxury Villa', x: 36, z: -48, kind: 'property' },
  { id: 'c_bahria_villa', label: 'Bahria Penthouse Villa', x: 39.5, z: -68.5, kind: 'property' },
  { id: 'c_outfit', label: 'Gulberg Garments (Outfits)', x: 67.2, z: -2, kind: 'outfit' },
  // North Outer Ring Highway
  { id: 'c_cafe', label: 'Pizza & Coffee Lounge', x: -56, z: -68.5, kind: 'shop' },
  { id: 'c_pump', label: 'Ring Petrol & Service', x: -22, z: -68.5, kind: 'shop' },
  { id: 'c_hospital', label: 'City General Hospital', x: 22, z: -68.5, kind: 'shop' },
  { id: 'c_pharmacy', label: 'Shifa Pharmacy', x: 56, z: -68.5, kind: 'shop' },
  // South Outer Ring Highway
  { id: 'c_terminal', label: 'Job: CNG Rickshaw / Bus Terminal', x: -54, z: 53.5, kind: 'jobs', jobId: 'rickshaw_run' },
  { id: 'c_bakery', label: 'Al-Madina Bakery', x: -22, z: 53.5, kind: 'shop' },
  { id: 'c_civic', label: 'Job: Mall Shop Assistant', x: 22, z: 53.5, kind: 'jobs', jobId: 'shop_clerk' },
  { id: 'c_mart', label: 'Punjab Super Mart (City)', x: 54, z: 53.5, kind: 'shop' },
  { id: 'c_travel', label: 'GT Road → Village', x: 0, z: 28, kind: 'travel' },
];

export function formatRs(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-PK')}`;
}
