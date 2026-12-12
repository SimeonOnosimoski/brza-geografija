/**
 * Small built-in English dictionary for the daily challenge and rooms.
 *
 * It removes the network from the common case: ordinary countries, cities,
 * rivers, mountains, plants and animals resolve instantly, even with no AI key
 * and no Wikimedia access. Anything missing is still sent to /api/verify.
 */
import type { CategoryId } from "./types";
import { normalizeAnswer } from "./normalize";

const DATA: Record<CategoryId, readonly string[]> = {
  drzava: [
    "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Argentina", "Armenia",
    "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados",
    "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia", "Botswana",
    "Brazil", "Brunei", "Bulgaria", "Burundi", "Cambodia", "Cameroon", "Canada", "Chad",
    "Chile", "China", "Colombia", "Comoros", "Congo", "Croatia", "Cuba", "Cyprus",
    "Czechia", "Denmark", "Djibouti", "Dominica", "Ecuador", "Egypt", "Eritrea",
    "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "France", "Gabon", "Gambia",
    "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guyana",
    "Haiti", "Honduras", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq",
    "Ireland", "Israel", "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya",
    "Kiribati", "Kosovo", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon",
    "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg",
    "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Mauritania",
    "Mauritius", "Mexico", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco",
    "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "Nicaragua",
    "Niger", "Nigeria", "Norway", "Oman", "Pakistan", "Palau", "Panama", "Paraguay",
    "Peru", "Philippines", "Poland", "Portugal", "Romania", "Russia", "Rwanda",
    "Samoa", "Senegal", "Serbia", "Seychelles", "Singapore", "Slovakia", "Slovenia",
    "Somalia", "Spain", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan",
    "Tajikistan", "Tanzania", "Thailand", "Togo", "Tonga", "Tunisia", "Turkey",
    "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "Uruguay", "Uzbekistan", "Vanuatu",
    "Vatican", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe",
    "United Kingdom", "United States", "New Zealand", "North Korea", "South Korea",
    "South Africa", "Sri Lanka", "Saudi Arabia", "San Marino", "Sierra Leone",
  ],
  grad: [
    "Abidjan", "Abu Dhabi", "Accra", "Addis Ababa", "Adelaide", "Alexandria", "Algiers",
    "Amsterdam", "Ankara", "Antwerp", "Athens", "Atlanta", "Auckland", "Austin", "Baghdad",
    "Baku", "Baltimore", "Bamako", "Bangkok", "Barcelona", "Beijing", "Beirut", "Belfast",
    "Belgrade", "Berlin", "Bern", "Birmingham", "Bogota", "Bologna", "Bombay", "Boston",
    "Bratislava", "Brisbane", "Bristol", "Brussels", "Bucharest", "Budapest", "Buenos Aires",
    "Cairo", "Calgary", "Cape Town", "Caracas", "Cardiff", "Chicago", "Copenhagen",
    "Dakar", "Dallas", "Damascus", "Delhi", "Denver", "Detroit", "Dhaka", "Doha", "Dublin",
    "Dubai", "Durban", "Edinburgh", "Florence", "Frankfurt", "Geneva", "Glasgow",
    "Guangzhou", "Hamburg", "Hanoi", "Havana", "Helsinki", "Hong Kong", "Houston",
    "Istanbul", "Jakarta", "Jerusalem", "Johannesburg", "Kabul", "Kampala", "Karachi",
    "Kathmandu", "Khartoum", "Kingston", "Kinshasa", "Krakow", "Kuala Lumpur", "Kyiv",
    "Lagos", "Lahore", "Las Vegas", "Leeds", "Lima", "Lisbon", "Liverpool", "London",
    "Los Angeles", "Luanda", "Lusaka", "Luxembourg", "Madrid", "Manila", "Maputo",
    "Marseille", "Melbourne", "Mexico City", "Miami", "Milan", "Minsk", "Montreal",
    "Moscow", "Mumbai", "Munich", "Nairobi", "Naples", "New York", "Nice", "Nicosia",
    "Orange", "Oslo", "Ottawa", "Oxford", "Paris", "Prague", "Pretoria", "Pristina", "Rabat",
    "Reykjavik", "Riga", "Rio de Janeiro", "Rome", "San Francisco", "Santiago",
    "Sarajevo", "Seattle", "Seoul", "Shanghai", "Skopje", "Sofia", "Stockholm",
    "Sydney", "Taipei", "Tallinn", "Tashkent", "Tbilisi", "Tehran", "Tel Aviv",
    "Tokyo", "Toronto", "Tunis", "Turin", "Valletta", "Vancouver", "Venice", "Vienna",
    "Vilnius", "Warsaw", "Wellington", "Zagreb", "Zurich",
  ],
  reka: [
    "Amazon", "Amur", "Arno", "Brahmaputra", "Colorado", "Columbia", "Congo", "Danube",
    "Darling", "Dnieper", "Don", "Douro", "Ebro", "Elbe", "Euphrates", "Ganges",
    "Garonne", "Indus", "Irrawaddy", "Jordan", "Lena", "Loire", "Mackenzie", "Mekong",
    "Mississippi", "Missouri", "Murray", "Nile", "Ob", "Oder", "Ohio", "Orange",
    "Orinoco", "Parana", "Rhine", "Rhone", "Rio Grande", "Sava", "Seine", "Shannon",
    "Tagus", "Thames", "Tiber", "Tigris", "Ural", "Volga", "Vistula", "Yangtze",
    "Yellow", "Yenisei", "Yukon", "Zambezi",
  ],
  planina: [
    "Alps", "Andes", "Apennines", "Atlas", "Carpathians", "Caucasus", "Denali",
    "Drakensberg", "Elbrus", "Everest", "Fuji", "Himalayas", "Kilimanjaro", "Matterhorn",
    "Olympus", "Pyrenees", "Rockies", "Sinai", "Snowdon", "Tatra", "Urals", "Vesuvius",
    "Whitney", "Zugspitze",
  ],
  rastenie: [
    "Acacia", "Almond", "Aloe", "Apple", "Ash", "Aspen", "Avocado", "Bamboo", "Banana",
    "Barley", "Basil", "Beech", "Birch", "Blackberry", "Bluebell", "Broccoli", "Cabbage",
    "Cactus", "Camellia", "Cantaloupe", "Carrot", "Cassava", "Cauliflower", "Cedar",
    "Celery", "Chard", "Cherry", "Chestnut", "Chili", "Chrysanthemum", "Cilantro",
    "Cinnamon", "Clementine", "Clover", "Coconut", "Coffee", "Corn", "Cotton",
    "Cranberry", "Crocus", "Cucumber", "Cypress", "Daffodil", "Daisy", "Dandelion", "Date", "Elm",
    "Eucalyptus", "Fern", "Fig", "Fir", "Flax", "Foxglove", "Garlic", "Geranium",
    "Ginger", "Ginkgo", "Grape", "Grass", "Hazel", "Heather", "Hibiscus", "Holly",
    "Hyacinth", "Iris", "Ivy", "Jasmine", "Juniper", "Kale", "Kiwi", "Lavender",
    "Lemon", "Lentil", "Lettuce", "Lily", "Lime", "Lotus", "Mango", "Maple", "Marigold",
    "Mint", "Moss", "Mushroom", "Nettle", "Oak", "Oat", "Olive", "Onion", "Orange",
    "Orchid", "Palm", "Papaya", "Parsley", "Pea", "Peach", "Peanut", "Pear", "Pepper",
    "Petunia", "Pine", "Plum", "Poppy", "Potato", "Pumpkin", "Radish", "Raspberry",
    "Rice", "Rose", "Rosemary", "Rubber", "Saffron", "Sage", "Sesame", "Spruce",
    "Strawberry", "Sunflower", "Thistle", "Thyme", "Tomato", "Tulip", "Turnip",
    "Vanilla", "Violet", "Walnut", "Wheat", "Willow", "Yarrow",
  ],
  zivotno: [
    "Aardvark", "Albatross", "Alligator", "Alpaca", "Anaconda", "Ant", "Antelope",
    "Armadillo", "Badger", "Bat", "Bear", "Beaver", "Bee", "Beetle", "Bison", "Boar",
    "Buffalo", "Butterfly", "Camel", "Capybara", "Cat", "Caterpillar", "Cattle",
    "Chameleon", "Cheetah", "Chicken", "Chimpanzee", "Chipmunk", "Cobra", "Cockroach",
    "Cod", "Condor", "Cougar", "Cow", "Coyote", "Crab", "Crane", "Cricket", "Crocodile",
    "Crow", "Cuckoo", "Deer", "Dingo", "Dog", "Dolphin", "Donkey", "Dove", "Dragonfly",
    "Duck", "Eagle", "Eel", "Elephant", "Elk", "Emu", "Falcon", "Ferret", "Finch",
    "Firefly", "Fish", "Flamingo", "Fly", "Fox", "Frog", "Gazelle", "Gecko", "Gerbil",
    "Giraffe", "Goat", "Goldfish", "Goose", "Gorilla", "Grasshopper", "Grouse",
    "Guinea pig", "Gull", "Hamster", "Hare", "Hawk", "Hedgehog", "Heron", "Hippo",
    "Horse", "Hummingbird", "Hyena", "Ibis", "Iguana", "Impala", "Jackal", "Jaguar",
    "Jay", "Jellyfish", "Kangaroo", "Kingfisher", "Kite", "Kiwi", "Koala", "Ladybug",
    "Lamb", "Lemur", "Leopard", "Lion", "Lizard", "Llama", "Lobster", "Locust", "Lynx",
    "Macaw", "Magpie", "Manatee", "Meerkat", "Mink", "Mole", "Mongoose", "Monkey",
    "Moose", "Mosquito", "Moth", "Mouse", "Mule", "Newt", "Nightingale", "Ocelot",
    "Octopus", "Okapi", "Opossum", "Orangutan", "Orca", "Ostrich", "Otter", "Owl",
    "Oyster", "Panda", "Panther", "Parrot", "Peacock", "Pelican", "Penguin", "Pheasant",
    "Pig", "Pigeon", "Piranha", "Platypus", "Pony", "Porcupine", "Porpoise", "Prawn",
    "Puffin", "Puma", "Python", "Rabbit", "Raccoon", "Ram", "Rat", "Rattlesnake",
    "Raven", "Reindeer", "Rhinoceros", "Robin", "Rooster", "Salamander", "Salmon",
    "Sardine", "Scorpion", "Seagull", "Seal", "Shark", "Sheep", "Shrimp", "Skunk",
    "Sloth", "Snail", "Snake", "Sparrow", "Spider", "Squid", "Squirrel", "Starfish",
    "Stork", "Swan", "Tapir", "Termite", "Tiger", "Toad", "Tortoise", "Toucan",
    "Trout", "Turkey", "Turtle", "Viper", "Vulture", "Wallaby", "Walrus", "Wasp",
    "Weasel", "Whale", "Wolf", "Wolverine", "Wombat", "Woodpecker", "Worm", "Yak",
    "Zebra",
  ],
};

/** `category\0word` keys, plus a spacing-free variant of every word. */
const INDEX: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Object.entries(DATA).map(([category, words]) => {
    const set = new Set<string>();
    for (const word of words) {
      const normalized = normalizeAnswer(word, "en");
      if (!normalized) continue;
      set.add(normalized);
      const collapsed = normalized.replace(/[\s-]+/g, "");
      if (collapsed !== normalized) set.add(collapsed);
    }
    return [category, set] as const;
  }),
);

/**
 * True when the answer is a common English word for that classic category.
 * Custom room categories have no list and always go to the check.
 */
export function isEnglishDictionaryWord(category: string, word: string): boolean {
  const set = INDEX.get(category);
  if (!set) return false;

  const normalized = normalizeAnswer(word, "en");
  if (!normalized) return false;
  if (set.has(normalized)) return true;

  const collapsed = normalized.replace(/[\s-]+/g, "");
  return collapsed !== normalized && set.has(collapsed);
}
