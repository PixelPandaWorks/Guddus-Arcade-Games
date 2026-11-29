export type WordCategory = 'ALL' | 'FOOD' | 'ANIMALS' | 'PLACES' | 'TECH' | 'OBJECTS' | 'NATURE';

export interface WordPair {
  id: string;
  category: Exclude<WordCategory, 'ALL'>;
  civilian: string;
  undercover: string;
  civilianIcon: string;
  undercoverIcon: string;
  civilianClues: string[];
  undercoverClues: string[];
  bluffClues: string[];
}

export const MR_WHITE_WORD_PAIRS: WordPair[] = [
  // FOOD
  {
    id: 'coffee-tea',
    category: 'FOOD',
    civilian: 'Coffee',
    undercover: 'Tea',
    civilianIcon: '☕',
    undercoverIcon: '🍵',
    civilianClues: ['Espresso', 'Roast', 'Morning mug', 'Bitter', 'Caffeine', 'Barista', 'Beans', 'Latte'],
    undercoverClues: ['Steep', 'Leaves', 'Kettle', 'Herbal', 'Afternoon', 'Bag', 'Soothing', 'Warm cup'],
    bluffClues: ['Hot drink', 'Cafe', 'Morning ritual', 'Aroma', 'Mug', 'Sugar optional']
  },
  {
    id: 'pizza-burger',
    category: 'FOOD',
    civilian: 'Pizza',
    undercover: 'Burger',
    civilianIcon: '🍕',
    undercoverIcon: '🍔',
    civilianClues: ['Slices', 'Crust', 'Oven', 'Pepperoni', 'Triangle', 'Cheese pull', 'Box', 'Italian'],
    undercoverClues: ['Bun', 'Patty', 'Grill', 'Fries', 'Stacked', 'Drive-thru', 'Sesame', 'Juicy'],
    bluffClues: ['Fast food', 'Party meal', 'Cheesy', 'Savory', 'Delivery', 'Comfort food']
  },
  {
    id: 'icecream-yogurt',
    category: 'FOOD',
    civilian: 'Ice Cream',
    undercover: 'Yogurt',
    civilianIcon: '🍦',
    undercoverIcon: '🥣',
    civilianClues: ['Cone', 'Scoop', 'Melts fast', 'Freezer', 'Sundae', 'Truck', 'Summer treat', 'Waffle'],
    undercoverClues: ['Probiotic', 'Spoon', 'Granola', 'Tangy', 'Breakfast cup', 'Greek', 'Cultured', 'Parfait'],
    bluffClues: ['Cold', 'Dairy', 'Creamy', 'Sweet', 'Flavors', 'Toppings']
  },
  {
    id: 'chocolate-caramel',
    category: 'FOOD',
    civilian: 'Chocolate',
    undercover: 'Caramel',
    civilianIcon: '🍫',
    undercoverIcon: '🍮',
    civilianClues: ['Cocoa', 'Dark', 'Bar', 'Truffle', 'Swiss', 'Brownie', 'Fudge', 'Bitter-sweet'],
    undercoverClues: ['Sticky', 'Golden', 'Burnt sugar', 'Chewy', 'Drizzle', 'Toffee', 'Apple dip', 'Gooey'],
    bluffClues: ['Dessert', 'Sweet tooth', 'Rich', 'Candy', 'Melts', 'Sauce']
  },
  {
    id: 'sushi-ramen',
    category: 'FOOD',
    civilian: 'Sushi',
    undercover: 'Ramen',
    civilianIcon: '🍣',
    undercoverIcon: '🍜',
    civilianClues: ['Seaweed', 'Roll', 'Raw', 'Wasabi', 'Soy sauce', 'Bite-sized', 'Vinegar rice', 'Ginger'],
    undercoverClues: ['Broth', 'Noodles', 'Slurp', 'Steaming', 'Bowl', 'Soft egg', 'Savory soup', 'Late night'],
    bluffClues: ['Japanese', 'Chopsticks', 'Umami', 'Restaurant', 'Flavorful', 'Popular']
  },
  {
    id: 'pancake-waffle',
    category: 'FOOD',
    civilian: 'Pancake',
    undercover: 'Waffle',
    civilianIcon: '🥞',
    undercoverIcon: '🧇',
    civilianClues: ['Flat', 'Stack', 'Griddle', 'Flip', 'Fluffy', 'Round', 'Diner', 'Batter'],
    undercoverClues: ['Grid', 'Crispy', 'Iron press', 'Belgian', 'Pockets', 'Crunchy', 'Square', 'Toasted'],
    bluffClues: ['Breakfast', 'Maple syrup', 'Butter', 'Golden', 'Sweet morning', 'Brunch']
  },
  {
    id: 'apple-pear',
    category: 'FOOD',
    civilian: 'Apple',
    undercover: 'Pear',
    civilianIcon: '🍎',
    undercoverIcon: '🍐',
    civilianClues: ['Cider', 'Pie', 'Orchard', 'Crunchy', 'Doctor away', 'Red or green', 'Core', 'Crisp'],
    undercoverClues: ['Bell-shaped', 'Soft', 'Juicy', 'Gritty skin', 'Poached', 'Narrow top', 'Delicate', 'Ripe'],
    bluffClues: ['Fruit', 'Tree', 'Seeds', 'Sweet snack', 'Autumn', 'Healthy']
  },

  // ANIMALS
  {
    id: 'wolf-fox',
    category: 'ANIMALS',
    civilian: 'Wolf',
    undercover: 'Fox',
    civilianIcon: '🐺',
    undercoverIcon: '🦊',
    civilianClues: ['Pack', 'Howl', 'Full moon', 'Alpha', 'Grey fur', 'Predator', 'Wilderness', 'Fang'],
    undercoverClues: ['Clever', 'Bushy tail', 'Orange', 'Den', 'Sly', 'Small hunter', 'Quick', 'Pointy ears'],
    bluffClues: ['Forest', 'Canine', 'Wild', 'Furry', 'Night', 'Hunter']
  },
  {
    id: 'dolphin-whale',
    category: 'ANIMALS',
    civilian: 'Dolphin',
    undercover: 'Whale',
    civilianIcon: '🐬',
    undercoverIcon: '🐋',
    civilianClues: ['Clicks', 'Playful', 'Jumping', 'Smart', 'Pod', 'Flipper', 'Acrobatic', 'Sleek'],
    undercoverClues: ['Massive', 'Deep sea', 'Singing', 'Krill', 'Spout', 'Giant tail', 'Migration', 'Ocean titan'],
    bluffClues: ['Ocean', 'Mammal', 'Blowhole', 'Swimming', 'Blue water', 'Fins']
  },
  {
    id: 'eagle-owl',
    category: 'ANIMALS',
    civilian: 'Eagle',
    undercover: 'Owl',
    civilianIcon: '🦅',
    undercoverIcon: '🦉',
    civilianClues: ['Soaring', 'Sharp eyes', 'Mountain peak', 'Wingspan', 'Day hunter', 'Emblem', 'Talons', 'Majestic'],
    undercoverClues: ['Nocturnal', 'Hoot', 'Swivel head', 'Silent flight', 'Wise', 'Big eyes', 'Midnight', 'Branch'],
    bluffClues: ['Feathers', 'Predator', 'Beak', 'Flying', 'Nest', 'Claws']
  },
  {
    id: 'lion-tiger',
    category: 'ANIMALS',
    civilian: 'Lion',
    undercover: 'Tiger',
    civilianIcon: '🦁',
    undercoverIcon: '🐯',
    civilianClues: ['Mane', 'Pride', 'Savanna', 'King', 'Golden', 'Roar', 'Africa', 'Sunbathing'],
    undercoverClues: ['Stripes', 'Jungle', 'Solitary', 'Swimmer', 'Orange', 'Stealth', 'Asia', 'Ambush'],
    bluffClues: ['Big cat', 'Apex', 'Fierce', 'Claws', 'Wild', 'Tail']
  },
  {
    id: 'butterfly-moth',
    category: 'ANIMALS',
    civilian: 'Butterfly',
    undercover: 'Moth',
    civilianIcon: '🦋',
    undercoverIcon: '🪲',
    civilianClues: ['Colorful', 'Garden', 'Daytime', 'Nectar', 'Monarch', 'Flowers', 'Graceful', 'Spring'],
    undercoverClues: ['Porch light', 'Night', 'Dusty wings', 'Fuzzy', 'Muted tones', 'Lamp', 'Flame', 'Nocturnal'],
    bluffClues: ['Cocoon', 'Wings', 'Insect', 'Flutter', 'Metamorphosis', 'Delicate']
  },
  {
    id: 'penguin-seal',
    category: 'ANIMALS',
    civilian: 'Penguin',
    undercover: 'Seal',
    civilianIcon: '🐧',
    undercoverIcon: '🦭',
    civilianClues: ['Tuxedo', 'Waddle', 'Flightless', 'Beak', 'Colony', 'Belly slide', 'Feathers', 'Egg'],
    undercoverClues: ['Whiskers', 'Bark', 'Flippers', 'Blubber', 'Clapping', 'Sleek coat', 'Rocks', 'Smooth'],
    bluffClues: ['Antarctica', 'Ice', 'Cold water', 'Fish', 'Swimmer', 'Arctic']
  },

  // PLACES
  {
    id: 'library-museum',
    category: 'PLACES',
    civilian: 'Library',
    undercover: 'Museum',
    civilianIcon: '📚',
    undercoverIcon: '🏛️',
    civilianClues: ['Whisper', 'Shelves', 'Borrow', 'Card', 'Study', 'Pages', 'Quiet zone', 'Aisles'],
    undercoverClues: ['Exhibit', 'Glass case', 'Ancient', 'Ticket', 'Gallery', 'Artifacts', 'Tour', 'Sculpture'],
    bluffClues: ['Quiet', 'History', 'Knowledge', 'Public building', 'Indoor', 'Educational']
  },
  {
    id: 'beach-desert',
    category: 'PLACES',
    civilian: 'Beach',
    undercover: 'Desert',
    civilianIcon: '🏖️',
    undercoverIcon: '🏜️',
    civilianClues: ['Waves', 'Towel', 'Sunscreen', 'Shells', 'Tide', 'Surf', 'Umbrella', 'Saltwater'],
    undercoverClues: ['Dunes', 'Cactus', 'Mirage', 'Dry', 'Oasis', 'Camel', 'Scorching', 'Barren'],
    bluffClues: ['Sand', 'Hot sun', 'Horizon', 'Footprints', 'Bright', 'Open space']
  },
  {
    id: 'cinema-theater',
    category: 'PLACES',
    civilian: 'Cinema',
    undercover: 'Theater',
    civilianIcon: '🎬',
    undercoverIcon: '🎭',
    civilianClues: ['Popcorn', 'Projector', 'Trailers', 'Big screen', 'Blockbuster', 'Surround sound', 'Soda', 'Dark room'],
    undercoverClues: ['Stage', 'Curtain', 'Live actors', 'Applause', 'Intermission', 'Balcony', 'Spotlight', 'Encore'],
    bluffClues: ['Tickets', 'Seats', 'Drama', 'Evening out', 'Audience', 'Showtime']
  },
  {
    id: 'airport-station',
    category: 'PLACES',
    civilian: 'Airport',
    undercover: 'Train Station',
    civilianIcon: '✈️',
    undercoverIcon: '🚉',
    civilianClues: ['Runway', 'Passport', 'Boarding gate', 'Security check', 'Duty free', 'Turbulence', 'Luggage belt', 'Terminal'],
    undercoverClues: ['Platform', 'Tracks', 'Conductor', 'Whistle', 'Commuter', 'Rail', 'Subway', 'Express'],
    bluffClues: ['Travel', 'Timetable', 'Departures', 'Suitcase', 'Waiting', 'Announcements']
  },
  {
    id: 'hospital-pharmacy',
    category: 'PLACES',
    civilian: 'Hospital',
    undercover: 'Pharmacy',
    civilianIcon: '🏥',
    undercoverIcon: '💊',
    civilianClues: ['Ambulance', 'Surgery', 'Ward', 'Stethoscope', 'Emergency', 'X-ray', 'Beds', 'Doctors'],
    undercoverClues: ['Prescription', 'Counter', 'Bottles', 'Aisle', 'Refill', 'Pills', 'Pharmacist', 'Bandages'],
    bluffClues: ['Health', 'Medicine', 'Care', 'Clean', 'White coat', 'Recovery']
  },
  {
    id: 'castle-palace',
    category: 'PLACES',
    civilian: 'Castle',
    undercover: 'Palace',
    civilianIcon: '🏰',
    undercoverIcon: '👑',
    civilianClues: ['Moat', 'Drawbridge', 'Dungeon', 'Stone walls', 'Knights', 'Fortress', 'Tower', 'Medieval'],
    undercoverClues: ['Chandelier', 'Marble', 'Gold trim', 'Ballroom', 'Gardens', 'Luxury', 'Throne room', 'Opulent'],
    bluffClues: ['Royalty', 'Crown', 'Historic', 'Huge', 'Guards', 'Tourist spot']
  },

  // TECH
  {
    id: 'laptop-tablet',
    category: 'TECH',
    civilian: 'Laptop',
    undercover: 'Tablet',
    civilianIcon: '💻',
    undercoverIcon: '📱',
    civilianClues: ['Hinge', 'Keyboard', 'Trackpad', 'Clamshell', 'Workstation', 'USB ports', 'Desk', 'Typing'],
    undercoverClues: ['Touchscreen', 'Stylus', 'Flat slab', 'Swipe', 'Drawing', 'App store', 'Lightweight', 'Couch'],
    bluffClues: ['Portable', 'Battery', 'Screen', 'Wi-Fi', 'Charger', 'Digital']
  },
  {
    id: 'headphones-speaker',
    category: 'TECH',
    civilian: 'Headphones',
    undercover: 'Speaker',
    civilianIcon: '🎧',
    undercoverIcon: '🔊',
    civilianClues: ['Private', 'Earcups', 'Noise cancel', 'Band', 'Commute', 'Personal', 'Over-ear', 'Studio'],
    undercoverClues: ['Room filling', 'Party', 'Bass thump', 'Loud', 'Shared', 'Shelf', 'Volume knob', 'Echo'],
    bluffClues: ['Music', 'Bluetooth', 'Audio', 'Sound', 'Wireless', 'Playlist']
  },
  {
    id: 'camera-telescope',
    category: 'TECH',
    civilian: 'Camera',
    undercover: 'Telescope',
    civilianIcon: '📷',
    undercoverIcon: '🔭',
    civilianClues: ['Shutter', 'Flash', 'Memory card', 'Portrait', 'Snapshot', 'Tripod', 'Memories', 'Click'],
    undercoverClues: ['Stars', 'Night sky', 'Planets', 'Observatory', 'Crater', 'Magnify', 'Galaxies', 'Eyepiece'],
    bluffClues: ['Lens', 'Focus', 'Zoom', 'Optics', 'View', 'Clear image']
  },
  {
    id: 'drone-helicopter',
    category: 'TECH',
    civilian: 'Drone',
    undercover: 'Helicopter',
    civilianIcon: '🛸',
    undercoverIcon: '🚁',
    civilianClues: ['Remote control', 'Quadcopter', 'Unmanned', 'Delivery', 'Battery pack', 'Aerial video', 'Buzzing', 'Compact'],
    undercoverClues: ['Pilot', 'Cockpit', 'Helipad', 'Rescue', 'Loud blades', 'Passengers', 'Chopper', 'Sky tour'],
    bluffClues: ['Hover', 'Propellers', 'Vertical lift', 'Sky', 'Flying', 'Rotors']
  },
  {
    id: 'smartwatch-compass',
    category: 'TECH',
    civilian: 'Smartwatch',
    undercover: 'Compass',
    civilianIcon: '⌚',
    undercoverIcon: '🧭',
    civilianClues: ['Wrist', 'Step count', 'Notifications', 'Heart rate', 'Strap', 'Recharge', 'Touch dial', 'Fitness'],
    undercoverClues: ['North', 'Magnetic', 'Needle', 'Hiking', 'Map', 'Explorer', 'Cardinal points', 'Pocket'],
    bluffClues: ['Round face', 'Direction', 'Gadget', 'Outdoor', 'Precision', 'Handy']
  },

  // OBJECTS
  {
    id: 'guitar-violin',
    category: 'OBJECTS',
    civilian: 'Guitar',
    undercover: 'Violin',
    civilianIcon: '🎸',
    undercoverIcon: '🎻',
    civilianClues: ['Strum', 'Frets', 'Pick', 'Six strings', 'Campfire', 'Rock', 'Chords', 'Acoustic'],
    undercoverClues: ['Bow', 'Chin rest', 'Orchestra', 'Classical', 'Four strings', 'Rosin', 'Elegance', 'Solo'],
    bluffClues: ['Wooden', 'Strings', 'Melody', 'Instrument', 'Tuning', 'Music']
  },
  {
    id: 'umbrella-raincoat',
    category: 'OBJECTS',
    civilian: 'Umbrella',
    undercover: 'Raincoat',
    civilianIcon: '☂️',
    undercoverIcon: '🧥',
    civilianClues: ['Canopy', 'Handle', 'Inside out', 'Foldable', 'Carry', 'Spokes', 'Shade', 'Pop open'],
    undercoverClues: ['Hood', 'Zipper', 'Yellow slicker', 'Wearable', 'Sleeves', 'Pockets', 'Hands-free', 'Layer'],
    bluffClues: ['Rain', 'Waterproof', 'Storm', 'Dry', 'Weather', 'Wet day']
  },
  {
    id: 'candle-flashlight',
    category: 'OBJECTS',
    civilian: 'Candle',
    undercover: 'Flashlight',
    civilianIcon: '🕯️',
    undercoverIcon: '🔦',
    civilianClues: ['Wax', 'Wick', 'Flame', 'Scented', 'Romantic', 'Birthday', 'Melts', 'Match'],
    undercoverClues: ['Beam', 'Batteries', 'Click switch', 'Camping', 'LED', 'Long range', 'Metal tube', 'Emergency'],
    bluffClues: ['Darkness', 'Light', 'Blackout', 'Glow', 'Night', 'Shadow']
  },
  {
    id: 'pillow-blanket',
    category: 'OBJECTS',
    civilian: 'Pillow',
    undercover: 'Blanket',
    civilianIcon: '🛏️',
    undercoverIcon: '🧣',
    civilianClues: ['Head', 'Fluffy', 'Case', 'Feathers', 'Neck support', 'Fight', 'Plump', 'Cool side'],
    undercoverClues: ['Warmth', 'Tuck in', 'Wool', 'Wrap around', 'Sofa throw', 'Quilt', 'Cover', 'Drape'],
    bluffClues: ['Bed', 'Sleep', 'Cozy', 'Soft', 'Nighttime', 'Comfort']
  },
  {
    id: 'mirror-window',
    category: 'OBJECTS',
    civilian: 'Mirror',
    undercover: 'Window',
    civilianIcon: '🪞',
    undercoverIcon: '🪟',
    civilianClues: ['Reflection', 'Vanity', 'Bathroom', 'Seven years', 'Self', 'Silver backing', 'Hair check', 'Reversed'],
    undercoverClues: ['Curtains', 'View outside', 'Breeze', 'Sill', 'Sunlight', 'Open air', 'Pane', 'Blinds'],
    bluffClues: ['Glass', 'Frame', 'Fragile', 'Clean', 'Clear', 'Wall']
  },
  {
    id: 'backpack-suitcase',
    category: 'OBJECTS',
    civilian: 'Backpack',
    undercover: 'Suitcase',
    civilianIcon: '🎒',
    undercoverIcon: '🧳',
    civilianClues: ['Straps', 'Shoulders', 'School', 'Hiking', 'Zippers', 'Hands-free', 'Books', 'Trail'],
    undercoverClues: ['Wheels', 'Rolling', 'Hard shell', 'Handlebar', 'Vacation', 'Hotel', 'Check-in', 'Clothes'],
    bluffClues: ['Packing', 'Travel', 'Storage', 'Carry', 'Trip', 'Heavy']
  },

  // NATURE
  {
    id: 'volcano-earthquake',
    category: 'NATURE',
    civilian: 'Volcano',
    undercover: 'Earthquake',
    civilianIcon: '🌋',
    undercoverIcon: '🌎',
    civilianClues: ['Lava', 'Crater', 'Eruption', 'Ash cloud', 'Magma', 'Cone peak', 'Smoke', 'Molten'],
    undercoverClues: ['Tremor', 'Fault line', 'Richter scale', 'Shaking', 'Aftershock', 'Rumble', 'Cracks', 'Seismic'],
    bluffClues: ['Disaster', 'Tectonic', 'Powerful', 'Earth', 'Danger', 'Unpredictable']
  },
  {
    id: 'rainbow-aurora',
    category: 'NATURE',
    civilian: 'Rainbow',
    undercover: 'Aurora',
    civilianIcon: '🌈',
    undercoverIcon: '🌌',
    civilianClues: ['After rain', 'Arch', 'Seven bands', 'Sunlight', 'Pot of gold', 'Prism', 'Daytime', 'Spectrum'],
    undercoverClues: ['Arctic night', 'Solar wind', 'Curtains', 'Green glow', 'Polar', 'Shimmer', 'Stars', 'Magnetic'],
    bluffClues: ['Sky', 'Colorful', 'Rare sight', 'Beautiful', 'Light', 'Glowing']
  },
  {
    id: 'river-waterfall',
    category: 'NATURE',
    civilian: 'River',
    undercover: 'Waterfall',
    civilianIcon: '🏞️',
    undercoverIcon: '🌊',
    civilianClues: ['Bridge', 'Kayak', 'Winding', 'Banks', 'Current', 'Delta', 'Flowing', 'Valley'],
    undercoverClues: ['Cliff', 'Mist', 'Roaring drop', 'Plunge', 'Spray', 'Cascade', 'Gravity', 'Edge'],
    bluffClues: ['Water', 'Fresh', 'Nature', 'Rushing', 'Scenic', 'Wet']
  },
  {
    id: 'snow-hail',
    category: 'NATURE',
    civilian: 'Snow',
    undercover: 'Hail',
    civilianIcon: '❄️',
    undercoverIcon: '🧊',
    civilianClues: ['Flakes', 'Soft', 'Skiing', 'Silent', 'White blanket', 'Snowman', 'Winter', 'Powder'],
    undercoverClues: ['Ice pellets', 'Dents cars', 'Loud', 'Thunderstorm', 'Hard', 'Bouncing', 'Painful', 'Summer storm'],
    bluffClues: ['Frozen', 'Cold', 'Sky', 'Weather', 'Melts', 'Clouds']
  },
  {
    id: 'sun-moon',
    category: 'NATURE',
    civilian: 'Sun',
    undercover: 'Moon',
    civilianIcon: '☀️',
    undercoverIcon: '🌙',
    civilianClues: ['Daylight', 'Heat', 'Star', 'Solar', 'Blinding', 'Tan', 'Noon', 'Dawn'],
    undercoverClues: ['Tides', 'Craters', 'Crescent', 'Orbit', 'Midnight', 'Lunar', 'Phases', 'Silver'],
    bluffClues: ['Sky', 'Round', 'Space', 'Bright', 'Eclipse', 'Horizon']
  },
  {
    id: 'forest-jungle',
    category: 'NATURE',
    civilian: 'Forest',
    undercover: 'Jungle',
    civilianIcon: '🌲',
    undercoverIcon: '🌴',
    civilianClues: ['Pine trees', 'Cabin', 'Autumn leaves', 'Deer', 'Campfire', 'Trail', 'Crisp air', 'Woods'],
    undercoverClues: ['Vines', 'Humid', 'Tropical', 'Dense canopy', 'Parrots', 'Monsoon', 'Tangled', 'Wild'],
    bluffClues: ['Trees', 'Green', 'Wildlife', 'Nature', 'Shade', 'Untamed']
  }
];
