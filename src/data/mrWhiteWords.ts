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
  },

  // ADDITIONAL FOOD
  {
    id: 'taco-burrito',
    category: 'FOOD',
    civilian: 'Taco',
    undercover: 'Burrito',
    civilianIcon: '🌮',
    undercoverIcon: '🌯',
    civilianClues: ['Crunchy shell', 'Folded', 'Tuesday', 'Open top', 'Small bite', 'Street cart', 'Lime wedge', 'Salsa'],
    undercoverClues: ['Wrapped tight', 'Foil', 'Rice inside', 'Huge meal', 'Rolled flour', 'Stuffed', 'Heavy', 'Cylinder'],
    bluffClues: ['Mexican', 'Tortilla', 'Beans', 'Cheese', 'Spicy', 'Guacamole']
  },
  {
    id: 'donut-bagel',
    category: 'FOOD',
    civilian: 'Donut',
    undercover: 'Bagel',
    civilianIcon: '🍩',
    undercoverIcon: '🥯',
    civilianClues: ['Glaze', 'Sprinkles', 'Fried', 'Sweet box', 'Frosting', 'Jelly filled', 'Bakery treat', 'Sugar'],
    undercoverClues: ['Cream cheese', 'Toasted', 'Chewy', 'Boiled dough', 'Sesame', 'Lox', 'Deli', 'Savory'],
    bluffClues: ['Ring shape', 'Hole in middle', 'Breakfast', 'Coffee pairing', 'Round', 'Bakery']
  },
  {
    id: 'pasta-noodles',
    category: 'FOOD',
    civilian: 'Pasta',
    undercover: 'Noodles',
    civilianIcon: '🍝',
    undercoverIcon: '🍜',
    civilianClues: ['Marinara', 'Parmesan', 'Al dente', 'Italian', 'Twirl fork', 'Meatballs', 'Pesto', 'Lasagna'],
    undercoverClues: ['Stir fry', 'Chopsticks', 'Wok', 'Soy sauce', 'Broth', 'Slurp', 'Udon', 'Sesame oil'],
    bluffClues: ['Boiled', 'Long strands', 'Carbs', 'Saucy', 'Warm bowl', 'Dinner']
  },
  {
    id: 'butter-cheese',
    category: 'FOOD',
    civilian: 'Butter',
    undercover: 'Cheese',
    civilianIcon: '🧈',
    undercoverIcon: '🧀',
    civilianClues: ['Toast spread', 'Stick', 'Melted popcorn', 'Churned', 'Baking', 'Softened', 'Unsalted', 'Sizzle pan'],
    undercoverClues: ['Cheddar', 'Aged', 'Grated', 'Swiss holes', 'Fondue', 'Pizza topping', 'Sharp', 'Wedge'],
    bluffClues: ['Dairy', 'Yellow', 'Creamy', 'Fridge', 'Rich', 'Kitchen staple']
  },
  {
    id: 'mango-peach',
    category: 'FOOD',
    civilian: 'Mango',
    undercover: 'Peach',
    civilianIcon: '🥭',
    undercoverIcon: '🍑',
    civilianClues: ['Tropical', 'Lassi', 'Flat pit', 'Bright yellow', 'Smoothie', 'Salsa', 'Sticky juice', 'Summer king'],
    undercoverClues: ['Fuzzy skin', 'Cobbler', 'Georgia', 'Blush pink', 'Orchard', 'Iced tea', 'Soft bite', 'Round stone'],
    bluffClues: ['Sweet fruit', 'Juicy', 'Orange flesh', 'Big pit', 'Summer', 'Fresh']
  },
  {
    id: 'popcorn-chips',
    category: 'FOOD',
    civilian: 'Popcorn',
    undercover: 'Chips',
    civilianIcon: '🍿',
    undercoverIcon: '🥔',
    civilianClues: ['Theater', 'Kernels', 'Microwave bag', 'Buttered', 'Bucket', 'Fluffy white', 'Movie night', 'Pop sound'],
    undercoverClues: ['Potato', 'Foil bag', 'Ridged', 'Dip bowl', 'Thin crisp', 'Barbecue flavor', 'Salty crunch', 'Snack aisle'],
    bluffClues: ['Crunchy', 'Salty', 'Snack', 'Couch', 'Handful', 'Binge watch']
  },

  // ADDITIONAL ANIMALS
  {
    id: 'lion-tiger',
    category: 'ANIMALS',
    civilian: 'Lion',
    undercover: 'Tiger',
    civilianIcon: '🦁',
    undercoverIcon: '🐯',
    civilianClues: ['Mane', 'Pride', 'Savanna', 'King', 'Golden fur', 'Africa', 'Roar', 'Cub'],
    undercoverClues: ['Stripes', 'Orange coat', 'Solitary', 'Bengal', 'Jungle', 'Swimmer', 'Asia', 'Stealth'],
    bluffClues: ['Big cat', 'Predator', 'Claws', 'Fierce', 'Zoo', 'Wild']
  },
  {
    id: 'frog-turtle',
    category: 'ANIMALS',
    civilian: 'Frog',
    undercover: 'Turtle',
    civilianIcon: '🐸',
    undercoverIcon: '🐢',
    civilianClues: ['Lily pad', 'Ribbit', 'Leap', 'Sticky tongue', 'Tadpole', 'Green hop', 'Slimy', 'Croak'],
    undercoverClues: ['Hard shell', 'Slow walk', 'Retract head', 'Flippers', 'Long life', 'Basking rock', 'Armored', 'Hatchling'],
    bluffClues: ['Pond', 'Amphibious', 'Green', 'Swims', 'Nature', 'Small']
  },
  {
    id: 'penguin-flamingo',
    category: 'ANIMALS',
    civilian: 'Penguin',
    undercover: 'Flamingo',
    civilianIcon: '🐧',
    undercoverIcon: '🦩',
    civilianClues: ['Tuxedo', 'Antarctica', 'Waddle', 'Slide on belly', 'Iceberg', 'Flightless', 'Huddle', 'Cold sea'],
    undercoverClues: ['Bright pink', 'One leg', 'Tall neck', 'Lagoon', 'Shrimp diet', 'Lawn ornament', 'Tropical', 'Flock'],
    bluffClues: ['Bird', 'Feathers', 'Beak', 'Zoo favorite', 'Colony', 'Water']
  },
  {
    id: 'bee-butterfly',
    category: 'ANIMALS',
    civilian: 'Bee',
    undercover: 'Butterfly',
    civilianIcon: '🐝',
    undercoverIcon: '🦋',
    civilianClues: ['Honey', 'Hive', 'Stinger', 'Buzz', 'Yellow stripes', 'Queen', 'Wax comb', 'Worker'],
    undercoverClues: ['Cocoon', 'Caterpillar', 'Colorful wings', 'Silent flutter', 'Monarch', 'Migration', 'Delicate', 'Net'],
    bluffClues: ['Flowers', 'Pollen', 'Wings', 'Garden', 'Spring', 'Insect']
  },
  {
    id: 'shark-octopus',
    category: 'ANIMALS',
    civilian: 'Shark',
    undercover: 'Octopus',
    civilianIcon: '🦈',
    undercoverIcon: '🐙',
    civilianClues: ['Dorsal fin', 'Sharp teeth', 'Great white', 'Jaws', 'Fast swimmer', 'Blood scent', 'Reef patrol', 'Cartilage'],
    undercoverClues: ['Eight arms', 'Ink cloud', 'Suction cups', 'Camouflage', 'Three hearts', 'Clever', 'Squeeze jar', 'Tentacles'],
    bluffClues: ['Ocean', 'Deep water', 'Marine', 'Predator', 'Aquarium', 'Wild']
  },
  {
    id: 'horse-camel',
    category: 'ANIMALS',
    civilian: 'Horse',
    undercover: 'Camel',
    civilianIcon: '🐴',
    undercoverIcon: '🐪',
    civilianClues: ['Gallop', 'Stable', 'Horseshoe', 'Derby race', 'Saddle', 'Hay', 'Mane', 'Ranch'],
    undercoverClues: ['Hump', 'Desert sand', 'Caravan', 'Spits', 'Oasis', 'Long eyelashes', 'Dry heat', 'Dunes'],
    bluffClues: ['Rideable', 'Four legs', 'Tall', 'Travel', 'Hooves', 'Strong']
  },

  // ADDITIONAL PLACES
  {
    id: 'airport-station',
    category: 'PLACES',
    civilian: 'Airport',
    undercover: 'Train Station',
    civilianIcon: '✈️',
    undercoverIcon: '🚉',
    civilianClues: ['Runway', 'Boarding pass', 'Security line', 'Gate', 'Duty free', 'Baggage claim', 'Pilot', 'Takeoff'],
    undercoverClues: ['Platform', 'Tracks', 'Locomotive', 'Conductor', 'Subway', 'Commuter', 'Whistle', 'Carriage'],
    bluffClues: ['Travel', 'Luggage', 'Departure board', 'Tickets', 'Crowded', 'Announcements']
  },
  {
    id: 'hospital-pharmacy',
    category: 'PLACES',
    civilian: 'Hospital',
    undercover: 'Pharmacy',
    civilianIcon: '🏥',
    undercoverIcon: '💊',
    civilianClues: ['Ambulance', 'Surgery', 'Emergency room', 'Doctors', 'Ward bed', 'Stethoscope', 'X-ray', 'Nurses'],
    undercoverClues: ['Prescription', 'Counter', 'Pills bottle', 'Bandages', 'Ointment', 'Refill', 'Aisles', 'Syrup'],
    bluffClues: ['Health', 'Medicine', 'Care', 'Clean', 'White coat', 'Recovery']
  },
  {
    id: 'cinema-theater',
    category: 'PLACES',
    civilian: 'Cinema',
    undercover: 'Theater',
    civilianIcon: '🎬',
    undercoverIcon: '🎭',
    civilianClues: ['Projector', 'Popcorn', 'Big screen', 'Trailers', 'Blockbuster', '3D glasses', 'Surround sound', 'Credits'],
    undercoverClues: ['Live actors', 'Stage curtain', 'Applause', 'Playbill', 'Spotlight', 'Balcony box', 'Encore', 'Broadway'],
    bluffClues: ['Dark room', 'Tickets', 'Rows of seats', 'Showtime', 'Entertainment', 'Evening out']
  },
  {
    id: 'library-bookstore',
    category: 'PLACES',
    civilian: 'Library',
    undercover: 'Bookstore',
    civilianIcon: '📚',
    undercoverIcon: '📖',
    civilianClues: ['Borrow free', 'Whisper quiet', 'Card', 'Due date', 'Study tables', 'Librarian', 'Dewey system', 'Return bin'],
    undercoverClues: ['Price tag', 'Bestsellers', 'Cash register', 'Brand new', 'Gift wrap', 'Coffee corner', 'Buy', 'Receipt'],
    bluffClues: ['Shelves', 'Pages', 'Novels', 'Reading', 'Authors', 'Calm']
  },
  {
    id: 'museum-zoo',
    category: 'PLACES',
    civilian: 'Museum',
    undercover: 'Zoo',
    civilianIcon: '🏛️',
    undercoverIcon: '🦒',
    civilianClues: ['Paintings', 'Statues', 'Fossils', 'Velvet rope', 'History hall', 'Quiet gallery', 'Artifacts', 'Curator'],
    undercoverClues: ['Enclosures', 'Feeding time', 'Safari', 'Zookeeper', 'Outdoor paths', 'Wild roars', 'Map', 'Habitats'],
    bluffClues: ['Field trip', 'Exhibits', 'Tickets', 'Tourists', 'Walking', 'Educational']
  },
  {
    id: 'hotel-camping',
    category: 'PLACES',
    civilian: 'Hotel',
    undercover: 'Campsite',
    civilianIcon: '🏨',
    undercoverIcon: '⛺',
    civilianClues: ['Room key', 'Lobby', 'Room service', 'Elevator', 'Check-in desk', 'Housekeeping', 'Minibar', 'Crisp sheets'],
    undercoverClues: ['Tent stakes', 'Campfire', 'Sleeping bag', 'Lantern', 'Marshmallows', 'Pine scent', 'Starry sky', 'Woods'],
    bluffClues: ['Overnight stay', 'Vacation', 'Luggage', 'Trip', 'Rest', 'Getaway']
  },

  // ADDITIONAL TECH
  {
    id: 'laptop-tablet',
    category: 'TECH',
    civilian: 'Laptop',
    undercover: 'Tablet',
    civilianIcon: '💻',
    undercoverIcon: '📱',
    civilianClues: ['Keyboard', 'Hinge', 'Trackpad', 'Clamshell', 'USB port', 'Typing essay', 'Desk work', 'Fan'],
    undercoverClues: ['Touchscreen', 'Stylus pen', 'Flat slab', 'Swipe apps', 'Drawing', 'Thin bezel', 'E-reader', 'Couch'],
    bluffClues: ['Portable', 'Screen', 'Battery', 'Wi-Fi', 'Charger', 'Digital']
  },
  {
    id: 'headphones-speaker',
    category: 'TECH',
    civilian: 'Headphones',
    undercover: 'Speaker',
    civilianIcon: '🎧',
    undercoverIcon: '🔊',
    civilianClues: ['Over ear', 'Private listening', 'Noise canceling', 'Headband', 'Commute', 'Cushions', 'Personal', 'Studio'],
    undercoverClues: ['Room filling', 'Party volume', 'Bass thump', 'Shared music', 'Bluetooth box', 'Tabletop', 'Loud', 'Stereo'],
    bluffClues: ['Audio', 'Music', 'Sound', 'Wireless', 'Volume', 'Beats']
  },
  {
    id: 'camera-telescope',
    category: 'TECH',
    civilian: 'Camera',
    undercover: 'Telescope',
    civilianIcon: '📷',
    undercoverIcon: '🔭',
    civilianClues: ['Shutter click', 'Flash', 'Photo album', 'Portrait', 'SD card', 'Selfie', 'Capture moment', 'Aperture'],
    undercoverClues: ['Night sky', 'Planets', 'Stars', 'Observatory', 'Stargazing', 'Tripod', 'Eyepiece', 'Galaxy'],
    bluffClues: ['Lens', 'Zoom', 'Focus', 'Glass optics', 'Clear view', 'Precision']
  },
  {
    id: 'drone-helicopter',
    category: 'TECH',
    civilian: 'Drone',
    undercover: 'Helicopter',
    civilianIcon: '🛸',
    undercoverIcon: '🚁',
    civilianClues: ['Remote control', 'Unmanned', 'Aerial video', 'Small battery', 'Four rotors', 'Hobbyist', 'Delivery test', 'Buzzing'],
    undercoverClues: ['Pilot seat', 'Helipad', 'Rescue airlift', 'Tail rotor', 'Loud blades', 'Passengers', 'Chopper', 'Cockpit'],
    bluffClues: ['Hover', 'Flying', 'Propellers', 'Sky view', 'Vertical lift', 'Wind']
  },
  {
    id: 'printer-scanner',
    category: 'TECH',
    civilian: 'Printer',
    undercover: 'Scanner',
    civilianIcon: '🖨️',
    undercoverIcon: '📠',
    civilianClues: ['Ink cartridge', 'Paper jam', 'Hard copy', 'Toner', 'Print button', 'Tray', 'Color pages', 'Warm sheets'],
    undercoverClues: ['Glass bed', 'PDF file', 'Digitize', 'Light bar', 'Copy image', 'Upload doc', 'Lid down', 'Optical'],
    bluffClues: ['Office desk', 'Documents', 'Paper', 'Cable', 'School work', 'Machine']
  },
  {
    id: 'vr-console',
    category: 'TECH',
    civilian: 'VR Headset',
    undercover: 'Game Console',
    civilianIcon: '🥽',
    undercoverIcon: '🎮',
    civilianClues: ['Strapped on face', '360 view', 'Motion sickness', 'Immersion', 'Lenses', 'Virtual world', 'Stand up', 'Visor'],
    undercoverClues: ['TV screen', 'Gamepad', 'Living room couch', 'Split screen', 'HDMI cable', 'Joystick', 'Cartridge', 'Controller'],
    bluffClues: ['Gaming', 'Play', 'Graphics', 'Buttons', 'Fun', 'Electronics']
  },

  // ADDITIONAL OBJECTS
  {
    id: 'umbrella-raincoat',
    category: 'OBJECTS',
    civilian: 'Umbrella',
    undercover: 'Raincoat',
    civilianIcon: '☂️',
    undercoverIcon: '🧥',
    civilianClues: ['Handle', 'Canopy', 'Folds up', 'Wind flips', 'Hold overhead', 'Spokes', 'Doorway stand', 'Pop open'],
    undercoverClues: ['Hood', 'Zipper', 'Wearable', 'Sleeves', 'Bright yellow', 'Pockets', 'Hands free', 'Waterproof jacket'],
    bluffClues: ['Storm', 'Rainy day', 'Stay dry', 'Puddles', 'Weather gear', 'Wet']
  },
  {
    id: 'backpack-suitcase',
    category: 'OBJECTS',
    civilian: 'Backpack',
    undercover: 'Suitcase',
    civilianIcon: '🎒',
    undercoverIcon: '🧳',
    civilianClues: ['Two straps', 'Shoulders', 'School books', 'Hiking trail', 'Light carry', 'Campus', 'Front pocket', 'Hands free'],
    undercoverClues: ['Rolling wheels', 'Telescopic handle', 'Checked bag', 'Hard shell', 'Airport carousel', 'Vacation clothes', 'Lock', 'Heavy'],
    bluffClues: ['Zipper', 'Packing', 'Travel', 'Storage', 'Carry', 'Compartments']
  },
  {
    id: 'guitar-violin',
    category: 'OBJECTS',
    civilian: 'Guitar',
    undercover: 'Violin',
    civilianIcon: '🎸',
    undercoverIcon: '🎻',
    civilianClues: ['Six strings', 'Pick', 'Strum', 'Campfire', 'Frets', 'Rock band', 'Chords', 'Acoustic'],
    undercoverClues: ['Horsehair bow', 'Chin rest', 'Orchestra', 'Classical', 'Small body', 'Rosin', 'Soloist', 'High pitch'],
    bluffClues: ['Wooden instrument', 'Strings', 'Music', 'Tuning pegs', 'Melody', 'Concert']
  },
  {
    id: 'candle-flashlight',
    category: 'OBJECTS',
    civilian: 'Candle',
    undercover: 'Flashlight',
    civilianIcon: '🕯️',
    undercoverIcon: '🔦',
    civilianClues: ['Wax', 'Wick', 'Flicker flame', 'Birthday cake', 'Scented jar', 'Matchstick', 'Melts down', 'Romantic'],
    undercoverClues: ['Batteries', 'Click switch', 'Bright beam', 'Camping', 'LED bulb', 'Metal tube', 'Search dark', 'Power outage'],
    bluffClues: ['Light source', 'Darkness', 'Glow', 'Nighttime', 'Emergency', 'Handheld']
  },
  {
    id: 'mirror-window',
    category: 'OBJECTS',
    civilian: 'Mirror',
    undercover: 'Window',
    civilianIcon: '🪞',
    undercoverIcon: '🪟',
    civilianClues: ['Reflection', 'Bathroom sink', 'Check hair', 'Silver backing', 'Seven years luck', 'Vanity', 'Self view', 'Foggy'],
    undercoverClues: ['See outside', 'Curtains', 'Fresh breeze', 'Sunlight', 'Sill', 'Blinds', 'Street view', 'Latch'],
    bluffClues: ['Glass', 'Frame', 'Wipe clean', 'Wall', 'Clear', 'Fragile']
  },
  {
    id: 'pillow-blanket',
    category: 'OBJECTS',
    civilian: 'Pillow',
    undercover: 'Blanket',
    civilianIcon: '🛏️',
    undercoverIcon: '🧣',
    civilianClues: ['Head rest', 'Fluff up', 'Case cover', 'Cool side', 'Feathers', 'Neck support', 'Pillow fight', 'Rectangle'],
    undercoverClues: ['Wrap around', 'Warmth', 'Fleece', 'Tuck in', 'Folded throw', 'Cozy sofa', 'Quilt', 'Cover body'],
    bluffClues: ['Soft', 'Bedtime', 'Sleep', 'Bedroom', 'Comfortable', 'Night']
  },

  // ADDITIONAL NATURE
  {
    id: 'desert-tundra',
    category: 'NATURE',
    civilian: 'Desert',
    undercover: 'Glacier',
    civilianIcon: '🏜️',
    undercoverIcon: '🏔️',
    civilianClues: ['Sand dunes', 'Cactus', 'Scorching sun', 'Mirage', 'Oasis', 'Sahara', 'Dry heat', 'Arid'],
    undercoverClues: ['Massive ice', 'Freezing', 'Crevasse', 'Polar cap', 'Slow drift', 'Blue ice', 'Arctic', 'Melting'],
    bluffClues: ['Extreme climate', 'Vast', 'Harsh', 'Remote', 'Landscape', 'Wilderness']
  },
  {
    id: 'lightning-tornado',
    category: 'NATURE',
    civilian: 'Lightning',
    undercover: 'Tornado',
    civilianIcon: '⚡',
    undercoverIcon: '🌪️',
    civilianClues: ['Electric bolt', 'Thunderclap', 'Bright flash', 'Zigzag sky', 'Strike tree', 'Split second', 'Static', 'Voltage'],
    undercoverClues: ['Spinning funnel', 'Siren warning', 'Twister', 'Basement shelter', 'Flying debris', 'Vortex', 'Plains', 'Swirling wind'],
    bluffClues: ['Severe storm', 'Dark clouds', 'Dangerous', 'Powerful', 'Nature fury', 'Weather']
  },
  {
    id: 'island-peninsula',
    category: 'NATURE',
    civilian: 'Island',
    undercover: 'Mountain',
    civilianIcon: '🏝️',
    undercoverIcon: '⛰️',
    civilianClues: ['Surrounded by sea', 'Palm trees', 'Boat ride', 'Castaway', 'Lagoon', 'Tropical shore', 'Ferry', 'Coastline'],
    undercoverClues: ['Summit peak', 'Steep climb', 'Snow cap', 'Altitude', 'Hiking boots', 'Echo valley', 'Ridge', 'Base camp'],
    bluffClues: ['Scenic view', 'Geography', 'Travel spot', 'Nature', 'Map', 'Adventure']
  },
  {
    id: 'rose-sunflower',
    category: 'NATURE',
    civilian: 'Rose',
    undercover: 'Sunflower',
    civilianIcon: '🌹',
    undercoverIcon: '🌻',
    civilianClues: ['Thorns', 'Red petals', 'Valentine', 'Bouquet', 'Perfume scent', 'Romance', 'Long stem', 'Garden bush'],
    undercoverClues: ['Tall stalk', 'Bright yellow', 'Edible seeds', 'Faces daylight', 'Summer field', 'Big brown center', 'Cheerful', 'Giant bloom'],
    bluffClues: ['Flower', 'Petals', 'Garden', 'Bees visit', 'Vase', 'Plant']
  },
  {
    id: 'comet-meteor',
    category: 'NATURE',
    civilian: 'Comet',
    undercover: 'Asteroid',
    civilianIcon: '☄️',
    undercoverIcon: '🪨',
    civilianClues: ['Glowing tail', 'Dirty snowball', 'Halley', 'Ice core', 'Rare orbit', 'Streak across sky', 'Vapor trail', 'Bright'],
    undercoverClues: ['Space rock', 'Belt between planets', 'Crater impact', 'Metallic', 'Tumbling', 'Dinosaurs', 'Mining', 'Drifting'],
    bluffClues: ['Outer space', 'Orbit', 'Solar system', 'Astronomy', 'Cosmic', 'Fast']
  },
  {
    id: 'cave-canyon',
    category: 'NATURE',
    civilian: 'Cave',
    undercover: 'Canyon',
    civilianIcon: '🕳️',
    undercoverIcon: '🏜️',
    civilianClues: ['Bats', 'Pitch dark', 'Stalactites', 'Underground', 'Headlamp', 'Damp stone', 'Cavern', 'Spelunking'],
    undercoverClues: ['Red cliffs', 'Open sky', 'Deep gorge', 'River below', 'Grand vista', 'Rim overlook', 'Erosion', 'Wide chasm'],
    bluffClues: ['Rock formations', 'Echo', 'Hiking', 'Geology', 'Ancient', 'Exploration']
  }
];
