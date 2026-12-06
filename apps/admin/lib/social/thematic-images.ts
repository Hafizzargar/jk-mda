/**
 * Curated high-resolution editorial news photos categorized by journalistic domain and J&K district.
 * STRICT EDITORIAL POLICY:
 * 1. ZERO PEOPLE / ZERO FACES: All backgrounds must feature pure landscapes, valleys, mountains,
 *    bridges, architectural landmarks, or people-free broadsheet/equipment textures.
 * 2. TOPIC-FIRST RELATABILITY: When a story covers Crime, Healthcare, Fatalities/Mourning,
 *    Accidents, Government Directives, Environment, Education, or Weather, it strictly selects
 *    an evocative, relevant background so the audience immediately connects with the report.
 * 3. DISTRICT SCENERY FALLBACK: If no specific thematic topic matches, it selects authentic
 *    geographical scenery for that exact region (Doda, Kishtwar, Srinagar, Jammu, etc.).
 */

export interface ThematicImagePool {
  domain: string;
  keywords: RegExp;
  images: { url: string; label: string }[];
}

/**
 * 1. Dedicated J&K District Scenery Pools (100% Landscape / Architecture - No People)
 */
export const DISTRICT_SCENERY_POOLS: Record<string, { url: string; label: string }[]> = {
  // Doda / Bhaderwah / Chenab Valley / Gandoh / Bhalessa / Thathri
  doda: [
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-1.jpg',
      label: 'Chenab River Gorge Flowing Through Doda Mountain Ridges at Sunset',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-2.jpg',
      label: 'Bhaderwah Padri & Jai Valley Alpine Meadow Slopes and Coniferous Forest',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-3.jpg',
      label: 'Suspension Bridge Across Chenab River Mountain Valley Corridor',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-4.jpg',
      label: 'Chenab River Basin Waterway Flanked by Highland Transportation Highway',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-5.jpg',
      label: 'Pul Doda Highway Bridge Over Swollen Chenab River',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-6.jpg',
      label: 'Aerial View of Dual Chenab Bridges and Mountain Highway Junction',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-7.jpg',
      label: 'Terraced Agricultural Cultivation Fields and Misty Deodar Slopes in Bhaderwah',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-8.jpg',
      label: 'Crystal-Clear Neeru Mountain Stream Flowing Through Rocky Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-9.jpg',
      label: 'Panoramic View of Rural Bhaderwah Mountain Hamlets and Pine Forests',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-10.jpg',
      label: 'Flowering Meadow Viewpoint Overlooking Bhaderwah Valley Basin',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-11.jpg',
      label: 'Eco-Resort Domes in Coniferous Mountain Foothills of Bhaderwah',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-12.jpg',
      label: 'Misty Highland Terrain and Distant Mountain Ridges Over Chenab Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-13.jpg',
      label: 'Gatha Lake Waterway Promenade with Snow-Clad Himalayan Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-14.jpg',
      label: 'Bhaderwah Town Valley Floor Settlement Surrounded by Coniferous Hills',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-15.jpg',
      label: 'Rolling Alpine Green Ridge with Viewpoint Gazebo in Jai Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-16.jpg',
      label: 'Historic Temple & Vibrant Double Rainbow Over Bhaderwah Mountain Slopes',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-17.jpg',
      label: 'Bhaderwah Educational Campus Against Majestic Snowcapped Himalayan Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-18.jpg',
      label: 'Panoramic Aerial View of Bhaderwah Town & Green Terraced Rice Fields',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-19.jpg',
      label: 'Wide Highland Valley Agricultural Terraces and Distant Snowy Ranges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-20.jpg',
      label: 'Lush Green Highland Meadow with Grazing Livestock Under Mountain Ridgelines',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-21.jpg',
      label: 'Dawn Mist Rising Over Valley Basin Below Snow-Clad Mountain Crest',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-22.jpg',
      label: 'Heavy Winter Snowfall Blanketing Pine Forests and Open Ground in Bhaderwah',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-23.jpg',
      label: 'Stately Winter Trees on Golden Field Before Snowcapped Mountain Vista',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-24.jpg',
      label: 'Turbulent Chenab River Rapids Rushing Through Steep Mountain Canyon',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-25.jpg',
      label: 'Picturesque Turquoise-Domed Ziyarat Shrine Perched Over Mountain Waters',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-26.jpg',
      label: 'Ancient Riverside Stone Temple on Boulder at Chenab River Confluence',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-27.jpg',
      label: 'Historic Boulder Shrine & Mountain Highway Along Turbulent Chenab Waters',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-28.jpg',
      label: 'Bhaderwah Sports Ground Flanked by Dense Pine Hills and Snowbound Mountain Ridge',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-29.jpg',
      label: 'Aerial View of Chenab Riverbank Township & Valley Settlement',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-30.jpg',
      label: 'Winding Highland Highway Following Turquoise Mountain River Gorge',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-31.jpg',
      label: 'Crystal-Clear Turquoise Chenab Waters Under Snow-Clad Himalayan Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-32.jpg',
      label: 'Steel Truss Bridge & Highway Corridor Across Rugged Chenab Mountain Gorge',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-33.jpg',
      label: 'Glacial Alpine Lake Under Towering Rocky Cirque Crests in Kailash Kund Range',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-34.jpg',
      label: 'High Himalayan Glacial Moraine Valley & Craggy Mountain Cirque',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-35.jpg',
      label: 'Padri Meadow Highland Pasture with Winding Alpine Stream Channel',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-36.jpg',
      label: 'Mountain Pass Panorama with Dramatic Cloud Formations Over Rugged Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-37.jpg',
      label: 'Baglihar Hydroelectric Power Station Dam Spillway Discharging River Torrent',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-38.jpg',
      label: 'Civic Institutional Campus & Town Settlement in Scenic Doda Valley Basin',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-39.jpg',
      label: 'Dense Deodar Pine Forest Ridge Shrouded in Atmospheric Highland Mist',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-40.jpg',
      label: 'Verdant Terraced Valley Slopes & Coniferous Forest Canopies of Bhaderwah',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-41.jpg',
      label: 'Chenab River Gorge Roadbed Flanked by Sheer Mountain Rock Faces',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-42.jpg',
      label: 'Sunlit Highland Alpine Ridge Overlooking Deep Forested Mountain Valleys',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-43.jpg',
      label: 'Pristine Mountain Stream Tumbling Over Boulders in Seoj Dhar Basin',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-44.jpg',
      label: 'Expansive Panoramic Vista of Mountain Ridgelines and Pine Covered Hills',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-45.jpg',
      label: 'Serene Highland Meadow Pastures Bordered by Coniferous Pine Forests',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-46.jpg',
      label: 'Snow-Dusted Mountain Peaks Towering Above Highland Rural Settlements',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-47.jpg',
      label: 'Evening Glow Over Chenab River Canyon & Surrounding Mountain Ranges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-48.jpg',
      label: 'Golden Hour Dusk Over Chenab River Waters Winding Through Deep Valley Gorge',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-49.jpg',
      label: 'Historic Vasuki Nag Temple with Vibrant Double Rainbow Over Pine Mountains',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-50.jpg',
      label: 'Panoramic Snowbound Himalayan Mountain Crest Above Valley Open Fields',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-51.jpg',
      label: 'Steel Bailey Bridge Spanning Mountain Stream Along Cliffside Gorge Road',
    },
  ],

  // Kishtwar / Marwah / Warwan / Chowgan
  kishtwar: [
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-1.jpg',
      label: 'Rushing Glacial Marwah River Flowing Past Riverside Settlement and Dense Pine Slopes',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-2.jpg',
      label: 'Turbulent White-Water Rapids of Marwah River Carving Through Coniferous Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-3.jpg',
      label: 'Highland Wooden Footbridge Spanning Glacial Torrent in Marwah Pine Forest',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-4.jpg',
      label: 'Rustic Timber Cantilever Bridge Across Rushing Mountain Torrent in Dachhan-Marwah',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-5.jpg',
      label: 'Panoramic Aerial View of Emerald Terraced Fields & Meandering River in Marwah Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-6.jpg',
      label: 'Sunlit Pine-Clad Mountain Ridgeline and Distant Alpine Crests Under Blue Sky',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-7.jpg',
      label: 'Towering Snow-Capped Brammah Massif & High Altitude Meadows in Kishtwar National Park',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-8.jpg',
      label: 'Cascading Mountain Waterfall Tumbling Over Massive Granite Boulders in Kishtwar',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-9.jpg',
      label: 'Hilltop Gazebo Pavilion Overlooking Mist-Covered Valleys and Distant Snow Ranges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-10.jpg',
      label: 'Winding Gravel Pass Road Through Alpine Meadows & Glacial Moraines at Margan-Sinthan',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-11.jpg',
      label: 'Stepped Alpine Cascade & Mountain Stream Rushing Down Rocky Scree Slopes',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-12.jpg',
      label: 'Glaciated Himalayan Peak with Cloud Bank Rising Behind Kishtwar Coniferous Forest',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-13.jpg',
      label: 'Panoramic View of Historic Kishtwar Township Framed by Rugged Mountain Ridges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-14.jpg',
      label: 'Dramatic High-Altitude Glacial Cirques, Arêtes & Snow Massifs Across Kishtwar Range',
    },
  ],

  // Srinagar / Dal Lake / Zabarwan / Jhelum River
  srinagar: [
    {
      url: 'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80',
      label: 'Dal Lake & Srinagar Riverfront at Dawn (Scenic Landscape)',
    },
    {
      url: 'https://images.unsplash.com/photo-1598091383021-15ddea10925d?auto=format&fit=crop&w=1200&q=80',
      label: 'Kashmir Valley Waterscape & Zabarwan Foothills',
    },
    {
      url: 'https://images.unsplash.com/photo-1516431883659-655d41c09bf9?auto=format&fit=crop&w=1200&q=80',
      label: 'Winter Pine Forest in Srinagar Foothills',
    },
  ],

  // Jammu / Kathua / Samba / Udhampur / Tawi River
  jammu: [
    {
      url: '/images/jammu/jammu-1.jpg',
      label: 'Jammu Smart City Flyover & Urban Transit Corridor',
    },
    {
      url: '/images/jammu/jammu-2.jpg',
      label: 'Jammu City Tawi Bridge Traffic & Tricolor Skyline',
    },
    {
      url: '/images/jammu/jammu-3.jpg',
      label: 'Historic Ranbir Singh Pura Heritage Brick Railway Station, Jammu',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-1.jpg',
      label: 'Aerial View of Katra & Jammu Foothill Valley Settlement Sprawling Across Shivalik Ridges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-2.jpg',
      label: 'Steep Craggy Slopes of Trikuta Mountains Rising Dramatically Above Shivalik Basin',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-3.jpg',
      label: 'Katra Town Complex and Shrine Board Infrastructure Framed by Towering Trikuta Hills',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-4.jpg',
      label: 'Pilgrimage Pathway Winding Across Lush Forested Slopes of Trikuta Mountains',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-5.jpg',
      label: 'Massive Salal Hydroelectric Project Dam Spillway Discharging Foaming Water on Chenab River',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-6.jpg',
      label: 'Sacred Baba Dhansar / Siar Baba Moss-Covered Grotto Waterfall Cascading into Turquoise Pool',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-7.jpg',
      label: 'World-Famous Chenab Rail Bridge Corridors Spanning Mountain Gorge Under Morning Mist',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-8.jpg',
      label: 'Tranquil Blue Waters of Surinsar-Mansar Lake Bordered by Shivalik Woodlands',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-9.jpg',
      label: 'Historic Dogra Gateway Arch Monument Welcoming Travelers on Jammu Regional Highway',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-10.jpg',
      label: 'Majestic Sri Venkateswara Swamy (Tirupati Balaji) Temple Gopuram at Sidhra, Jammu',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-11.jpg',
      label: 'Panoramic Temple Plaza Viewpoint Overlooking Tawi River Basin & Jammu Cityscape',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-12.jpg',
      label: 'Vibrant Sunset Glow Over Shivalik Mountain Ridgeline & Distant Jammu Horizon',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-13.jpg',
      label: 'Historic Bahu Fort Red Sandstone Ramparts & Arched Colonnade Above Tawi Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-14.jpg',
      label: 'Ancient Stone Bastions & Watchtowers of Bahu Fort Perched Over Tawi River Corridor',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-15.jpg',
      label: 'Sacred Mansar-Surinsar Lake Waters Bordered by Lush Shivalik Pine Forest',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-16.jpg',
      label: 'Atmospheric Overcast Panoramic View Across Mansar-Surinsar Lake Promenade',
    },
  ],

  // Ramban / Reasi (Chenab Rail Bridge / Banihal / Salal)
  ramban: [
    {
      url: 'https://images.unsplash.com/photo-1517032337119-a883e1ba1ef8?auto=format&fit=crop&w=1200&q=80',
      label: 'Mountain Pass Highway & Engineering Curves',
    },
    {
      url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
      label: 'Chenab River Gorge & Mountain Transportation',
    },
  ],
  reasi: [
    {
      url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
      label: 'Chenab Rail Bridge Corridor & Reasi Valleys',
    },
    {
      url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
      label: 'Reasi River Basin & Mountain Terrain',
    },
  ],

  // Pir Panjal / Rajouri / Poonch / Mughal Road
  rajouri: [
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-1.jpg',
      label: 'High Alpine Glacial Valley with Braided Streams and Dark Rocky Peaks in Pir Panjal Range',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-2.jpg',
      label: 'Spectacular Cloud Inversion and Sea of Clouds Floating Beneath Snowy Pir Panjal Crests',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-3.jpg',
      label: 'Sharp Snowbound Pyramid Peak Rising Over Coniferous Pine Slopes in Pir Panjal Massif',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-4.jpg',
      label: 'Sunset Glow and Golden Twilight Clouds Over Misty Foothill Ridges of Rajouri',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-5.jpg',
      label: 'High-Altitude Snowbound Glacier Cirque and Alpine Pass Along Pir Panjal Mountain Corridor',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-6.jpg',
      label: 'Expansive Aerial Panorama of Snow-Capped Pir Panjal Mountain Ridges Across the Horizon',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/rajouri/rajouri-7.jpg',
      label: 'Panoramic Aerial View of Rajouri Township Valley Flanked by Verdant Green Hills and Agricultural Terraces',
    },
  ],
  poonch: [
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-1.jpg',
      label: 'Historic Poonch Fort & Moti Mahal Palace Heritage Architecture with Classical Arches',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-2.jpg',
      label: 'Lush Highland Alpine Pasture & Mountain Stream in Dehra Ki Gali Under Pine Forest Slopes',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-3.jpg',
      label: 'Mughal Garden Riverside Water Channel & Heritage Promenade in Poonch',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-4.jpg',
      label: 'Expansive Grassy Mountain Plateau Viewpoint with Solitary Pine Tree Overlooking Pir Panjal Valleys',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-5.jpg',
      label: 'Hillside Village Settlement with Terraced Slopes Below Snowbound Pir Panjal Mountain Crests',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-6.jpg',
      label: 'Snow-Covered Highland Ridge with Historic Stone Heritage Outpost Overlooking Winter Valley',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-7.jpg',
      label: 'High-Voltage Power Transmission Corridor Crossing Cloud-Shrouded Pine Ridges on Mughal Road',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-8.jpg',
      label: 'Mughal Road Alpine Highway Flanked by Winter Snowbanks & Jagged Pir Panjal Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-9.jpg',
      label: 'Poonch River Rapids & Rocky Mountain Gorge Confluence with Tilted Boulder Formations',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-10.jpg',
      label: 'Snowcapped Pir Panjal Mountain Range Viewed Across Verdant Agricultural Fields of Poonch',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-11.jpg',
      label: 'High-Altitude Pir Panjal Glacial Snowfield Under Dramatic Storm Clouds on Mughal Road Pass',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/poonch/poonch-12.jpg',
      label: 'Turquoise Alpine Glacial Lake Nestled in Craggy Pir Panjal Massifs (Seven Lakes / Nandan Sar)',
    },
  ],

  // Kashmir Valley Districts (Anantnag / Baramulla / Kupwara / Pulwama / Kulgam / Shopian / Ganderbal / Budgam / Bandipora)
  kashmir_valley: [
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-1.jpg',
      label: 'Traditional Mud-Roof Dhok Log Cabin in Lush Alpine Meadow Surrounded by Dense Pine Forests',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-2.jpg',
      label: 'Snowbound Terraced Apple Orchards and Hillside Valley Villages Under Winter Snows',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-3.jpg',
      label: 'Historic Octagonal Verinag Spring Reservoir with Azure Waters and Mughal Arches (Origin of Jhelum River)',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-4.jpg',
      label: 'Mughal Heritage Water Pavilion Arcade and Emerald Spring Pool Reflection',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-5.jpg',
      label: 'Mughal Garden Central Water Canal Lined by Stately Chinar Trees and Heritage Lampposts',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-6.jpg',
      label: 'Autumn Colors at Verinag Spring with Golden Chinar Leaves Reflected in Crystalline Spring Waters',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-7.jpg',
      label: 'Mughal Garden Waterways and Pavilion Covered Under Deep Chilai Kalan Winter Snow',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kashmir/kashmir-8.jpg',
      label: 'Terraced Agricultural Rice Fields and Winding Mountain Foothill Roadways in Rural Kashmir Valley',
    },
  ],

  // Ladakh / Leh / Kargil / Zanskar / Nubra
  ladakh: [
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-1.jpg',
      label: 'Turquoise Alpine Lake & Winding Himalayan High-Pass Highway',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-2.jpg',
      label: 'Leh Town Valley Night Panorama Under Snowbound Mountain Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-3.jpg',
      label: 'High Altitude Mountain Pass Hairpin Curves & Himalayan Switchbacks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-4.jpg',
      label: 'Changthang Cold Desert Plateau & Pashmina Pastures Against Glacial Ridges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-5.jpg',
      label: 'Historic Hilltop Buddhist Monastery Gompa & Snowcapped Trans-Himalayan Peaks',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-6.jpg',
      label: 'Leh Heritage Bazaar Streetscape Adorned with Buddhist Prayer Flags',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-7.jpg',
      label: 'Indus River Valley Oasis & Golden Sunlit Cold Desert Ranges',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-8.jpg',
      label: 'Stakna Monastery Architecture on Craggy Mountain Knoll Overlooking Greenery',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-9.jpg',
      label: 'Sangam Confluence of Indus and Zanskar Rivers in Rugged Mountain Canyon',
    },
    {
      url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/ladakh/ladakh-10.jpg',
      label: 'Azure Mountain Lake & Winding High-Altitude Himalayan Highway Pass',
    },
  ],
};

/**
 * 2. Thematic Non-Human Topic Pools (100% People-Free)
 * Ordered intentionally so specific high-impact events (Fatalities, Accidents, Fires, Crime, Healthcare,
 * Government Directives, Environment) match first with relatable, domain-specific visual context.
 */
export const THEMATIC_SOCIAL_POOLS: ThematicImagePool[] = [
  // 1. Fatalities / Demise / Mourning / Casualties / Condolences (Solemn, respectful, quiet dawn mist & vigil flame)
  {
    domain: 'fatalities_mourning',
    keywords: /\b(dies|died|death|deaths|dead|demise|passes away|passed away|mourns|mourning|grief|condolence|condolences|succumbed|succumbs|mortal remains|body found|body recovered|loss of life|tragic loss|tragic demise|martyred|fatalities|fatal)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1603574670812-d24560880210?auto=format&fit=crop&w=1200&q=80',
        label: 'Solemn Memorial Vigil Candlelight Flame in Darkness',
      },
      {
        url: 'https://images.unsplash.com/photo-1516431883659-655d41c09bf9?auto=format&fit=crop&w=1200&q=80',
        label: 'Quiet Somber Morning Mist over Highland Pine Ridges',
      },
      {
        url: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?auto=format&fit=crop&w=1200&q=80',
        label: 'Tranquil Sunlight through Misty Mountain Canopy',
      },
      {
        url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
        label: 'Dignified Silent Mountain Ridge at Dusk',
      },
      {
        url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1200&q=80',
        label: 'Dark Misty Coniferous Forest in Deep Solemn Silence',
      },
    ],
  },

  // 2. Accidents / Vehicle Collisions / Road Mishaps (User-Provided Authentic Crash & Incident Photos)
  {
    domain: 'accidents_collisions',
    keywords: /\b(accident|accidents|crash|crashes|collision|collided|overturned|overturns|pileup|mishap|mishaps|road mishap|skidded|plunges|plunged|hit and run|head-on|fatal crash|fatal accident)\b/i,
    images: [
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/accident/accident-1.jpg',
        label: 'Two-Vehicle Head-On Crash & Severe Side Impact Collision',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/accident/accident-2.jpg',
        label: 'Overturned Vehicle Highway Mishap & Emergency Responders',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/accident/accident-3.jpg',
        label: 'Mountain Gorge Ravine Passenger Minibus Crash & Rescue Operation',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/accident/accident-4.jpg',
        label: 'Severe Multi-Vehicle Highway Rear-End Collision',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/accident/accident-5.jpg',
        label: 'Highway Transit Collision Scene with Yellow Caution Barrier Tape',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/accident/accident-6.jpg',
        label: 'Two-Vehicle Severe Side-Impact Crash & Crushed Chassis Incident',
      },
    ],
  },

  // 3. Fire / Emergencies / Inferno / Cylinder Blasts (User-Provided Authentic Incident Photos)
  {
    domain: 'fire_emergency',
    keywords: /\b(fire|blaze|inferno|gutted|gutting|cylinder blast|firefighters|fire brigade|fire tenders|rescue operation|engulfed in flames|massive blaze)\b/i,
    images: [
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-3.jpg',
        label: 'Gutted Building Inferno, Charred Debris & LPG Cylinder Blast',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-1.jpg',
        label: 'Forest Wildfire Response & Pine Firefighting Operations',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-2.jpg',
        label: 'Power Substation Transformer Grid & Electrical Incident Scene',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-5.jpg',
        label: 'Disaster Emergency Search & Rubble Debris Rescue Operation',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-6.jpg',
        label: 'Flash Flood Swollen River Rapid Water Rescue Team',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-4.jpg',
        label: 'Emergency Water Rescue Lifebuoy & Coastal Lifeguard Post',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/fire/fire-7.jpg',
        label: 'Forest Firefighters & Ground Wildfire Containment Operation',
      },
    ],
  },

  // 4. War / Defense / Military / Frontier Conflict / Line of Control (User-Provided Authentic Military & Frontier Photos)
  {
    domain: 'war_defense_conflict',
    keywords: /\b(war|warfare|conflict|military|army|iaf|navy|armed forces|airstrike|air strike|missile|missiles|artillery|defense|defence|lac|loc|line of control|shelling|mortar|drone strike|border clash|frontline|battle|combat|tanks|defense ministry|pentagon|ceasefire violation|skirmish|cross-border|anti-terror operation)\b/i,
    images: [
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-9.jpg',
        label: 'Border Security Barbed Wire Fence & High-Watchtower Line of Control Patrol',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-3.jpg',
        label: 'Himalayan High-Altitude Ridge Line of Control Observation Post',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-7.jpg',
        label: 'Surface-to-Air Missile Defense System & Strategic Artillery Battery',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-6.jpg',
        label: 'Indian Armed Forces Strategic Fleet: Tanks, Fighter Jets, Rockets & Aircraft Carrier',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-5.jpg',
        label: 'Airborne Attack Helicopters & Tactical Airstrike Squadron',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-2.jpg',
        label: 'Frontline Mortar Shelling & Combat Artillery Detonation',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-8.jpg',
        label: 'Frontline Special Forces Commando on Counter-Terror Alert',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-1.jpg',
        label: 'Infantry Tactical Patrol & Combat Maneuver',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-4.jpg',
        label: 'Urban Warfare & Devastated Conflict Infrastructure',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/war/war-10.jpg',
        label: 'Armed Forces Combat Patrol & Frontier Security Reconnaissance',
      },
    ],
  },

  // 5. Diplomatic Talks / Peace Summits / Bilateral Dialogue / Treaties
  {
    domain: 'talks_diplomacy',
    keywords: /\b(talk|talks|dialogue|dialogues|summit|peace talks|bilateral talks|roundtable|negotiation|negotiations|negotiate|ceasefire talks|truce talks|treaty|accord|delegation|envoy|diplomatic|diplomat|diplomats|peace pact|mou|bilateral meeting|peace parley|peace summit|peace accord|global summit|foreign minister|foreign affairs)\b/i,
    images: [
      {
        url: '/images/diplomacy/diplomacy-1.jpg',
        label: 'Bilateral Diplomatic Handshake Against International Flags',
      },
      {
        url: '/images/diplomacy/diplomacy-2.png',
        label: 'International Summit Roundtable Delegates & World Map Concept',
      },
      {
        url: '/images/diplomacy/diplomacy-3.jpg',
        label: 'United Nations General Assembly Podium & World Diplomatic Stage',
      },
      {
        url: '/images/diplomacy/diplomacy-4.png',
        label: 'Global Partnership Handshake Over World Map Cartography',
      },
      {
        url: '/images/diplomacy/diplomacy-5.jpg',
        label: 'International Multilateral Conference Round-Table Delegations',
      },
      {
        url: '/images/diplomacy/diplomacy-6.png',
        label: 'World Leaders International Peace Summit Delegation Group',
      },
      {
        url: '/images/diplomacy/diplomacy-7.jpg',
        label: 'Summit Negotiation Table with International Desk Flags',
      },
      {
        url: '/images/diplomacy/diplomacy-8.png',
        label: 'Bilateral Diplomatic Accord Table with National Delegations',
      },
      {
        url: '/images/diplomacy/diplomacy-9.png',
        label: 'Global Cooperation Flagpoles & World Map Under Open Sky',
      },
      {
        url: '/images/diplomacy/diplomacy-10.jpg',
        label: 'Peace Accord Hands Painted as World Map with Flying White Doves',
      },
      {
        url: 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1200&q=80',
        label: 'Summit Conference Chamber Microphones & Administrative Desks',
      },
      {
        url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80',
        label: 'Executive Diplomatic Round Summit Negotiation Table (Empty)',
      },
      {
        url: 'https://images.unsplash.com/photo-1555848962-6e79363ec58f?auto=format&fit=crop&w=1200&q=80',
        label: 'Classical Diplomatic Summit Facade & International Pillars',
      },
      {
        url: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
        label: 'Official Bilateral Accord Documents & Summit Treaty Desk',
      },
      {
        url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80',
        label: 'International Diplomatic Convention Center Pavilion',
      },
    ],
  },

  // 6. Crime / Police / Law Enforcement / Raids / Seizures (Strobe beacons, tactical barricades, evidence desks)
  {
    domain: 'crime_police',
    keywords: /\b(crime|crimes|police|fir|arrest|arrested|raid|raids|seized|contraband|narcotics|drugs|smuggling|smuggler|smugglers|theft|thief|robbery|scam|fraud|cybercrime|cyber|hacker|hacking|extortion|bribe|bribery|investigation|investigating|detained|suspect|suspects|encounter|terrorist|terrorists|militant|militants|militancy|arms|ammunition|checkpoint|cops|dsp|sp|ssp|nia|cbi|manhunt|violence|knife|stabbing|assault|women safety)\b/i,
    images: [
      {
        url: '/images/crime/crime-1.png',
        label: 'Yellow Crime Scene Do Not Cross Tape Cordon on Ground',
      },
      {
        url: '/images/crime/crime-2.png',
        label: 'Handcuffed Prisoner Hands Through Prison Jail Cell Bars',
      },
      {
        url: '/images/crime/crime-3.jpg',
        label: 'Night Police Line Do Not Cross Perimeter with Strobe Lights',
      },
      {
        url: '/images/crime/crime-4.png',
        label: 'National Crime Investigation & Anti-Offense Graphic Map',
      },
      {
        url: '/images/crime/crime-5.jpg',
        label: 'Forensic Crime Scene in Rain with Chalk Body Outline & Patrol Lights',
      },
      {
        url: '/images/crime/crime-6.jpg',
        label: 'Handcuffed Suspect in Custody Hands Behind Back',
      },
      {
        url: '/images/crime/crime-7.jpg',
        label: 'Cyber Crime & Global Digital Threat Security Graphic',
      },
      {
        url: '/images/crime/crime-8.png',
        label: 'Forensic Specialist Photographing Crime Scene Evidence Markers',
      },
      {
        url: '/images/crime/crime-9.png',
        label: 'Cyber Crime Detection Matrix & Digital Security Padlock',
      },
      {
        url: '/images/crime/crime-10.png',
        label: 'Anti-Crime Prohibitory Sign Behind Prison Iron Bars',
      },
      {
        url: '/images/crime/crime-11.jpg',
        label: 'Dark Hooded Cyber Hacker with Glowing Binary Stream Over Map',
      },
      {
        url: '/images/crime/crime-12.jpg',
        label: 'Stop Violence Against Women & Harassment Awareness Illustration',
      },
      {
        url: '/images/crime/crime-13.png',
        label: 'Stop Violence Against Women Protest Placard & Red Hand Palm',
      },
      {
        url: '/images/crime/crime-14.png',
        label: 'Dark Shadow Silhouette of Armed Attacker with Knife',
      },
      {
        url: '/images/crime/crime-15.jpg',
        label: 'Dramatic Red Crime Scene Do Not Cross Tape Visual',
      },
      {
        url: '/images/crime/crime-16.png',
        label: 'Official J&K Police Insignia & Ashoka Lion Crest',
      },
      {
        url: '/images/crime/crime-17.png',
        label: 'J&K Police Official Eagle Emblem Crest',
      },
      {
        url: '/images/crime/crime-18.jpg',
        label: 'J&K Police & Security Forces Highway Naka & Vehicle Inspection',
      },
      {
        url: '/images/crime/crime-19.jpg',
        label: 'J&K Police Mobile Command Tactical Operations Vehicle',
      },
      {
        url: '/images/crime/crime-20.jpg',
        label: 'J&K Police Night Armored Vehicle Cordon & Search Operation (CASO)',
      },
      {
        url: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=1200&q=80',
        label: 'Police Vehicle Strobe Patrol Lights on Empty Road',
      },
      {
        url: 'https://images.unsplash.com/photo-1573068111653-f18bef611c8a?auto=format&fit=crop&w=1200&q=80',
        label: 'Police Cordon & Safety Investigation Perimeter',
      },
      {
        url: 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=1200&q=80',
        label: 'Law Enforcement Case Archives & Official Documents',
      },
      {
        url: 'https://images.unsplash.com/photo-1676181739678-47d76dc38a87?auto=format&fit=crop&w=1200&q=80',
        label: 'Forensic Legal Investigation Desk & Official Gavel',
      },
    ],
  },

  // 5. Healthcare / Clinical / Hospitals / Medical Treatment (Clinical corridors, stethoscope, lab research)
  {
    domain: 'healthcare',
    keywords: /\b(health|healthcare|hospital|hospitals|doctor|doctors|medical|medicine|medicines|clinical|clinic|clinics|patient|patients|nurse|nurses|surgery|surgeon|surgeons|icu|ward|gmc|skims|smhs|sdh|chc|phc|opd|paramedic|stipend|mbbs|treatment|vaccine|vaccination|disease|illness|virus|infection|food safety|ayushman|sonography|ultrasound)\b/i,
    images: [
      {
        url: '/images/healthcare/healthcare-1.png',
        label: 'Clinical Stethoscope with Digital Medical Informatics & Health Diagnostics UI',
      },
      {
        url: '/images/healthcare/healthcare-2.png',
        label: 'Hospital Pediatric Inpatient Ward with Attending Nurse & Vital Signs Monitor',
      },
      {
        url: '/images/healthcare/healthcare-3.jpg',
        label: 'AI Digital Healthcare Cross Interface & Robotic Medical Technology',
      },
      {
        url: '/images/healthcare/healthcare-4.jpg',
        label: 'Ultrasound Sonography Diagnostic Imaging Machine & Patient Examination Bed',
      },
      {
        url: '/images/healthcare/healthcare-5.jpg',
        label: 'SKIMS Soura & Government Medical College Srinagar Campus Twilight View',
      },
      {
        url: '/images/healthcare/healthcare-6.jpg',
        label: 'Sher-i-Kashmir Institute of Medical Sciences (SKIMS) Multi-Storey Hospital Facade',
      },
      {
        url: '/images/healthcare/healthcare-7.jpg',
        label: 'Jammu & Kashmir Sub-District Hospital (SDH) & Rural Healthcare Complex',
      },
      {
        url: '/images/healthcare/healthcare-8.jpg',
        label: 'Government Medical College (GMC) Doda High-Altitude Himalayan Campus',
      },
      {
        url: '/images/healthcare/healthcare-9.jpg',
        label: 'Associated Hospital GMC / District Hospital Doda Main Entrance & Ambulances',
      },
      {
        url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Hospital Clinical Corridor & Medical Ward',
      },
      {
        url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1200&q=80',
        label: 'Clinical Stethoscope & Diagnostic Equipment on Consultation Desk',
      },
      {
        url: 'https://images.unsplash.com/photo-1538108149393-fbbd81895907?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Healthcare Center & Medical Facility Exterior',
      },
      {
        url: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80',
        label: 'Pharmaceutical Clinical Laboratory & Diagnostic Glassware',
      },
    ],
  },

  // 6. Environmental / Waste / Dump / Ecological Conservation / Wetlands (Pristine rivers, forest canopy, wetlands)
  {
    domain: 'environment_waste_tribunal',
    keywords: /\b(dump|dumping|waste|garbage|tribunal|ngt|pollution|polluted|environment|environmental|forest|forests|greenery|wetland|wetlands|river basin|waterway|waterways|inspection|swachh|sanitation|ecology|ecological|conservation|wildlife|afforestation|deforestation|tree|sapling|plantation|biodiversity|climate|climate change|timber|logging|mining|quarry|landfill|solid waste|plastic waste)\b/i,
    images: [
      {
        url: '/images/environment/environment-1.jpg',
        label: 'Official J&K Forest Department Emblem Crest & Mountain Wildlife Logo',
      },
      {
        url: '/images/environment/environment-2.png',
        label: 'Hands Holding Green Plant Sapling for Afforestation & Tree Plantation Drive',
      },
      {
        url: '/images/environment/environment-3.jpg',
        label: 'Satellite View of Earth Atmosphere, Clouds & Planetary Climate Science',
      },
      {
        url: '/images/environment/environment-4.jpg',
        label: 'Community Hands Holding Soil & Green Saplings in Forest Conservation',
      },
      {
        url: '/images/environment/environment-5.jpg',
        label: '3D Eco-Friendly Planet Model with Renewable Energy & Sustainable City',
      },
      {
        url: '/images/environment/environment-6.jpg',
        label: 'Natural Wildlife Sanctuary Watering Hole with Elephants, Zebras & Storks',
      },
      {
        url: '/images/environment/environment-7.jpg',
        label: 'Global Biodiversity Conservation & Flora-Fauna Ecological Equilibrium',
      },
      {
        url: '/images/environment/environment-8.jpg',
        label: 'Highland Forest Timber Logging, Pine Stumps & Mountain Deforestation',
      },
      {
        url: '/images/environment/environment-9.jpg',
        label: 'Illegal Mining, Soil Degradation & Riverbed Quarry Excavation Pits',
      },
      {
        url: '/images/environment/environment-10.jpg',
        label: 'Lone Surviving Forest Tree Standing Amidst Barren Clear-Cut Stumps',
      },
      {
        url: '/images/environment/environment-11.jpg',
        label: 'Charred Wildfire Timber & Blackened Slash-and-Burn Forest Clearing',
      },
      {
        url: '/images/environment/environment-12.jpg',
        label: 'Overflowing Municipal Plastic Garbage Bin in Open Meadow Landfill',
      },
      {
        url: '/images/environment/environment-13.jpg',
        label: 'Massive Solid Waste Municipal Garbage Mountain & Landfill Dump',
      },
      {
        url: '/images/environment/environment-14.jpg',
        label: 'Urban Municipal Solid Waste Landfill with Residential High-Rise Skyline',
      },
      {
        url: '/images/environment/environment-15.jpg',
        label: 'Roadside Municipal Solid Waste Plastic Dump & Urban Sanitation Waste',
      },
      {
        url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
        label: 'Natural Mountain River Basin & Ecological Waterways',
      },
      {
        url: 'https://images.unsplash.com/photo-1473448912268-2022ce9509d8?auto=format&fit=crop&w=1200&q=80',
        label: 'Alpine Forest Canopy & Environmental Conservation',
      },
      {
        url: 'https://images.unsplash.com/photo-1598091383021-15ddea10925d?auto=format&fit=crop&w=1200&q=80',
        label: 'Kashmir Wetlands & Natural Ecological Reserve',
      },
      {
        url: 'https://images.unsplash.com/photo-1676181739678-47d76dc38a87?auto=format&fit=crop&w=1200&q=80',
        label: 'Judicial Environmental Tribunal Bench & Official Gavel',
      },
    ],
  },

  // 7. Government / Administration / Civil Secretariat / Governance / Circulars / Orders (100% NO PEOPLE - Architecture, Boardrooms, Official Desks)
  {
    domain: 'government_administration',
    keywords: /\b(government|govt|administration|administrative|secretariat|civil secretariat|raj bhawan|cabinet|deputy commissioner|commissioner|dc office|chief secretary|lieutenant governor|lg office|circular|order|directive|notification|official notification|policy|governance|public works|pwd|jal shakti|revenue department|administration mandates|administration orders)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1555848962-6e79363ec58f?auto=format&fit=crop&w=1200&q=80',
        label: 'Grand Neoclassical Government Secretariat Pillars & Facade (No People)',
      },
      {
        url: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?auto=format&fit=crop&w=1200&q=80',
        label: 'Dignified Classical Broadsheet & Government Archive Chamber',
      },
      {
        url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80',
        label: 'Executive Boardroom Conference Table with Official Seating (Empty)',
      },
      {
        url: 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1200&q=80',
        label: 'Summit Conference Chamber Microphones & Administrative Desks',
      },
      {
        url: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
        label: 'Official Administrative Broadsheet Gazette & Document Archives',
      },
    ],
  },

  // 8. Education / Academia / Universities / Schools / Board Exams (Library stacks, study desks, campuses)
  {
    domain: 'education_academia',
    keywords: /\b(school|schools|college|colleges|university|universities|exam|exams|examination|result|results|students|student|admissions|curriculum|syllabus|board exam|cbse|jkbose|academic|scholarship|degree|classroom|lecture)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=1200&q=80',
        label: 'University Library Bookshelves & Academic Study Hall',
      },
      {
        url: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=1200&q=80',
        label: 'Historic University Campus Quadrangle Facade',
      },
      {
        url: 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=1200&q=80',
        label: 'Academic Textbooks & Jurisprudence Library Archive',
      },
      {
        url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Academic University Architecture & Campus Pavilion',
      },
    ],
  },

  // 9. Judiciary / High Court / Supreme Court / Bail / Verdicts (Official gavel, law library)
  {
    domain: 'judiciary_court',
    keywords: /\b(court|high court|supreme court|judge|judges|judiciary|gavel|plea|hearing|bail|verdict|bench|justice|legal|prosecutor|advocate|lawyer|quash|quashed|petition|interim relief)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1676181739678-47d76dc38a87?auto=format&fit=crop&w=1200&q=80',
        label: 'Judicial Wooden Gavel & Broadsheet Legal Bench',
      },
      {
        url: 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=1200&q=80',
        label: 'Law Library & Legal Document Volumes',
      },
      {
        url: 'https://images.unsplash.com/photo-1555848962-6e79363ec58f?auto=format&fit=crop&w=1200&q=80',
        label: 'High Court Neoclassical Pillars & Judicial Architecture',
      },
    ],
  },

  // 10. Saffron / Pampore / Agriculture / Orchards / Farming (100% NO HANDS, NO PEOPLE)
  {
    domain: 'agriculture_saffron',
    keywords: /\b(saffron|pampore|zafran|grower|growers|horticulture|agriculture|farmer|farmers|kisan|crop|crops|harvest|apple|apples|orchard|orchards|mandi|field|fields|cultivation|paddy|fruit growers)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=1200&q=80',
        label: 'Kashmir Valley Apple Orchards & Rural Farmland',
      },
      {
        url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
        label: 'Terraced Agricultural Soils & High-Yield Cultivation Fields',
      },
      {
        url: 'https://images.unsplash.com/photo-1500651230702-0e2d8a49d4ad?auto=format&fit=crop&w=1200&q=80',
        label: 'Golden Hour Agricultural Farmland & Valley Harvest',
      },
      {
        url: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?auto=format&fit=crop&w=1200&q=80',
        label: 'Golden Agricultural Valley Crops & Scenic Slopes',
      },
    ],
  },

  // 11. Weather / Snowfall / Avalanche / Rain / Landslide / Winter / Frost (Snowbound roads, blizzard, storms)
  {
    domain: 'weather_winter',
    keywords: /\b(snow|snowfall|snowbound|winter|chillai kalan|frost|sub-zero|avalanche|blizzard|cold wave|freeze|freezing|rain|cloudburst|flood|landslide|downpour|weather forecast|met centre|imd)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1483921020237-2ff51e8e4b22?auto=format&fit=crop&w=1200&q=80',
        label: 'Winter Snowstorm & Himalayan Sub-Zero Freeze',
      },
      {
        url: 'https://images.unsplash.com/photo-1491002052546-bf38f186af56?auto=format&fit=crop&w=1200&q=80',
        label: 'Glacial Mountain Peaks & Alpine Frost',
      },
      {
        url: 'https://images.unsplash.com/photo-1516431883659-655d41c09bf9?auto=format&fit=crop&w=1200&q=80',
        label: 'Snow-Clad Coniferous Pine Forest in Winter Mist',
      },
      {
        url: 'https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=1200&q=80',
        label: 'Storm Clouds & Atmospheric Mountain Ridge',
      },
      {
        url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
        label: 'Alpine Winter Valley Ridge under Heavy Cloudburst',
      },
    ],
  },

  // 12. Economy / Trade / Banking / Markets / Inflation (Financial charts, commerce desks)
  {
    domain: 'economy_trade',
    keywords: /\b(economy|economic|trade|traders|market|markets|stock|stocks|banking|bank|banks|inflation|price rise|gst|tax|commercial|business|finance|financial)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1200&q=80',
        label: 'Financial Analytics & Market Commerce Charts',
      },
      {
        url: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
        label: 'Commercial Business Exchange & Broadsheet Documents',
      },
      {
        url: 'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?auto=format&fit=crop&w=1200&q=80',
        label: 'Financial Market Trends & Treasury Broadsheet Data',
      },
    ],
  },

  // 13. Transit / Highway / Infrastructure / NH-44 / Zoji-la / Railways / Tunnels (Engineering curves & passes)
  {
    domain: 'transit_highways',
    keywords: /\b(highway|highways|road|roads|traffic|transit|nh-44|nh-244|mughal road|vehicle|vehicles|bus|buses|truck|trucks|transport|tunnel|tunnels|zoji-la|zojila|railway|train|vande bharat|bridge|chenab bridge)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1517032337119-a883e1ba1ef8?auto=format&fit=crop&w=1200&q=80',
        label: 'Mountain Highway Pass & Himalayan Transportation Corridor',
      },
      {
        url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
        label: 'Highway Transit Infrastructure & Mountain Road',
      },
      {
        url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-51.jpg',
        label: 'Highland Mountain Highway & Bailey Bridge Transport Corridor',
      },
    ],
  },

  // 13b. Tunnels & Mountain Passes (Zojila, Z-Morh, Chenani-Nashri, Banihal, Chattargala)
  {
    domain: 'tunnels',
    keywords: /\b(tunnel|tunnels|z-morh|zmorh|zojila|zoji-la|chenani-nashri|shyama prasad mukherjee|banihal tunnel|qazigund tunnel|chattargala|shinkun la|breakthrough|portal|underpass|viaduct)\b/i,
    images: [
      {
        url: '/images/tunnels/tunnel-1.jpg',
        label: 'Mountain Tunnel Excavation Bore & Rockface Breakthrough',
      },
      {
        url: '/images/tunnels/tunnel-2.jpg',
        label: 'Highway Mountain Tunnel Portal Entrance & Cut-Slope',
      },
      {
        url: '/images/tunnels/tunnel-3.jpg',
        label: 'Zojila High-Altitude Himalayan Tunnel Portal',
      },
      {
        url: '/images/tunnels/tunnel-4.jpg',
        label: 'Snowbound Twin-Tube Himalayan Highway Tunnel & Bridge',
      },
      {
        url: '/images/tunnels/tunnel-5.jpg',
        label: 'Illuminated Modern Two-Lane Highway Tunnel Interior',
      },
      {
        url: '/images/tunnels/tunnel-6.jpg',
        label: 'Heavy Machinery & Tunnel Portal Construction Site',
      },
    ],
  },

  // 14. Protests / Demonstrations / Strikes / Aspirants Agitations / Assembly Uproar
  {
    domain: 'protests_demonstrations',
    keywords: /\b(protest|protests|protested|protesting|protester|protesters|strike|strikes|striking|hunger strike|demonstration|demonstrations|demonstrating|demonstrators|rally|rallies|sit-in|dharna|agitation|agitations|aspirants|jkssb|jkpsc|uproar|sloganeering|placard|placards|boycott|demands|outrage|gherao|march|protest march)\b/i,
    images: [
      {
        url: '/images/protest/protest-1.png',
        label: 'Mass Aspirants & Students Protest Outside Press Club Jammu',
      },
      {
        url: '/images/protest/protest-2.jpg',
        label: 'Youth Demonstration with National Flags & Social Justice Placards',
      },
      {
        url: '/images/protest/protest-3.png',
        label: 'Jammu & Kashmir Services Selection Board (JKSSB) Signboard',
      },
      {
        url: '/images/protest/protest-4.png',
        label: 'Peaceful Winter Sit-In Demonstration with Placards in Kashmir',
      },
      {
        url: '/images/protest/protest-5.png',
        label: 'Evening Torchlight & Mobile Screen Protest Demonstration',
      },
      {
        url: '/images/protest/protest-6.jpg',
        label: 'Employees Rain Sit-In Demonstration with Umbrellas & Demands',
      },
      {
        url: '/images/protest/protest-7.png',
        label: 'Protesters Silhouette Raising Placards & Banners Graphic',
      },
      {
        url: '/images/protest/protest-8.png',
        label: 'Defiant Raised Fists Demonstration Graphic',
      },
      {
        url: '/images/protest/protest-9.jpg',
        label: 'Legislative Assembly House Uproar, Confrontation & Protest',
      },
    ],
  },

  // 15. National & Global Broadsheet / Wire / Diplomacy (Satellite telemetry, global architecture)
  {
    domain: 'global_national_wire',
    keywords: /\b(international|diplomacy|foreign affairs|united nations|un|israel|gaza|russia|ukraine|china|lac|border dispute|national|union cabinet|parliament|policy|new delhi|global wire|white house)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80',
        label: 'Global Telemetry & Worldwide Satellite Geopolitics',
      },
      {
        url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Public Secretariat Architectural Center',
      },
      {
        url: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
        label: 'Broadsheet Documents & World Newsroom Desk',
      },
    ],
  },
];

/**
 * Fallback diverse pool (broadsheet journalism, printing press, editorial desk - strictly NO people)
 */
export const GENERAL_BROADSHEET_FALLBACKS = [
  'https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&w=1200&q=80', // Broadsheet press
  'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80', // Modern journalism newsroom desk
  'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80', // Dal lake dawn landscape
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80', // Chenab valley river basin
  'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80', // Pir Panjal mountain pass
];

/**
 * Authentic Inside Jammu & Kashmir Scenery Pool (100% Landscapes & Architecture - Zero People)
 * Strictly used whenever a news report originates from or references Jammu & Kashmir.
 */
export const JK_AUTHENTIC_SCENIC_POOL = [
  'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80', // Dal Lake & Srinagar Riverfront at Dawn
  'https://images.unsplash.com/photo-1598091383021-15ddea10925d?auto=format&fit=crop&w=1200&q=80', // Kashmir Valley Waterscape & Zabarwan Foothills
  'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-1.jpg', // Chenab River Gorge & Doda Mountain Ridges
  'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/doda/doda-2.jpg', // Bhaderwah Coniferous Mountain Slopes & Alpine Meadows
  'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-1.jpg', // Aerial View of Katra & Jammu Foothill Valley Settlement
  'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/kishtwar/kishtwar-1.jpg', // Rushing Glacial Marwah River Flowing Past Riverside Settlement
  'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=1200&q=80', // Kashmir Valley Apple Orchards & Rural Farmland
  'https://images.unsplash.com/photo-1516431883659-655d41c09bf9?auto=format&fit=crop&w=1200&q=80', // Snow-Clad Coniferous Pine Forest in Winter Mist
  'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80', // Chenab Rail Bridge Corridor & Mountain Pass
  'https://images.unsplash.com/photo-1491002052546-bf38f186af56?auto=format&fit=crop&w=1200&q=80', // Glacial Himalayan Mountain Peaks & Alpine Frost
];

/**
 * Normalizes district names from user input, article fields, or headline mentions.
 */
function normalizeDistrictKey(districtStr?: string | null): string | null {
  if (!districtStr) return null;
  const d = districtStr.toLowerCase().trim();

  // 1. Chenab Valley Combined (Doda, Kishtwar, Marwah, Ramban, Banihal)
  if (
    d.includes('doda') || d.includes('bhaderwah') || d.includes('gandoh') || d.includes('thathri') ||
    d.includes('assar') || d.includes('premnagar') || d.includes('bhalessa') || d.includes('marmat') ||
    d.includes('pul doda') || d.includes('chenab valley') ||
    d.includes('kishtwar') || d.includes('marwah') || d.includes('warwan') || d.includes('paddar') ||
    d.includes('padder') || d.includes('dachhan') || d.includes('chowgan') || d.includes('sinthan') ||
    d.includes('chattran') || d.includes('ramban') || d.includes('banihal') || d.includes('batote') ||
    d.includes('ramsu') || d.includes('gool')
  ) return 'doda';

  // 2. Jammu, Reasi, Poonch & Surrounding Belts (Jammu, Udhampur, Katra, Akhnoor, Samba, Mansar, Reasi, Poonch)
  if (
    d.includes('jammu') || d.includes('bahu fort') || d.includes('tawi') || d.includes('akhnoor') ||
    d.includes('rs pura') || d.includes('nagrota') || d.includes('kathua') || d.includes('samba') ||
    d.includes('udhampur') || d.includes('mansar') || d.includes('surinsar') ||
    d.includes('reasi') || d.includes('katra') || d.includes('salal') || d.includes('vaishno devi') ||
    d.includes('chenab bridge') || d.includes('poonch') || d.includes('mandi') || d.includes('surankote') ||
    d.includes('mendhar') || d.includes('mughal road')
  ) return 'jammu';

  if (d.includes('rajouri') || d.includes('nowshera') || d.includes('sunderbani') || d.includes('pir panjal')) return 'rajouri';
  if (d.includes('leh') || d.includes('kargil') || d.includes('ladakh') || d.includes('zanskar') || d.includes('nubra') || d.includes('drass') || d.includes('changthang')) return 'ladakh';

  // 3. Kashmir Valley & Srinagar (Dal Lake) Combined
  if (
    d.includes('srinagar') || d.includes('dal lake') || d.includes('lal chowk') || d.includes('zabarwan') ||
    ['anantnag', 'baramulla', 'kupwara', 'pulwama', 'kulgam', 'shopian', 'budgam', 'ganderbal', 'bandipora', 'kashmir', 'gulmarg', 'pahalgam', 'sonamarg'].some((vd) => d.includes(vd))
  ) {
    return 'kashmir_valley';
  }

  return null;
}

/**
 * Selects an authentic, 100% PEOPLE-FREE editorial background image.
 *
 * Priority Order:
 * 1. Topic-First Matching: Check Topic-Specific Non-Human Pools
 *    (Fatalities/Mourning, Accidents/Collisions, Fire/Disaster, Crime/Police,
 *     Healthcare, Environment/Ecology, Government/Administration, Education,
 *     Judiciary, Agriculture/Saffron, Weather, Economy, Transit)
 * 2. Specific District Match (Doda, Kishtwar, Srinagar, Jammu, etc.) -> Authentic Regional Scenery
 * 3. Broadsheet & Himalayan Valley Fallback Pool
 */
export function isAdminPortalImageUrl(url?: string | null): boolean {
  const clean = (url || '').trim().toLowerCase();
  if (!clean) return false;
  if (
    clean.includes('unsplash.com') ||
    clean.includes('pexels.com') ||
    clean.includes('pixabay.com') ||
    clean.includes('shutterstock.com') ||
    clean.includes('istockphoto.com') ||
    clean.includes('gettyimages.com')
  ) {
    return false;
  }
  return (
    clean.includes('.supabase.co/storage/') ||
    clean.includes('kjcpl.site') ||
    clean.startsWith('/')
  );
}

export function selectThematicSocialImage(context?: {
  title?: string;
  category?: string | null;
  district?: string | null;
  id?: string;
  content?: string | null;
  excerpt?: string | null;
  adminPortalOnly?: boolean;
  customOverrides?: {
    topics?: Record<string, { url: string; label: string }[]>;
    districts?: Record<string, { url: string; label: string }[]>;
  } | null;
}): string {
  const adminPortalOnly = Boolean(context?.adminPortalOnly);
  const pickFromPool = (pool?: { url: string; label: string }[] | null, hashVal = 0): string | null => {
    if (!pool || pool.length === 0) return null;
    const candidates = adminPortalOnly ? pool.filter((img) => isAdminPortalImageUrl(img.url)) : pool;
    if (candidates.length === 0) return null;
    return candidates[hashVal % candidates.length].url;
  };
  const title = (context?.title || '').trim();
  const category = (context?.category || '').trim();
  const rawDistrict = (context?.district || '').trim();
  const excerpt = (context?.excerpt || '').trim();
  const contentSnippet = (context?.content || '').slice(0, 500).trim();
  const combined = `${title} ${category} ${rawDistrict} ${excerpt} ${contentSnippet}`.toLowerCase();

  const seed = (context?.id || title || 'kjcpl-news').toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const absHash = Math.abs(hash);

  // 0. Absolute Top Priority: Accident in Title or Story Context
  // Whenever the word "accident", "crash", "collision", "overturned", or "mishap" appears in the title,
  // strictly and immediately select one of the user-provided real accident images.
  const isAccidentStory =
    /\b(accident|accidents|crash|crashes|collision|collided|overturned|overturns|pileup|mishap|mishaps|road mishap|skidded|plunges|plunged|hit and run|head-on)\b/i.test(title) ||
    /\b(accident|accidents)\b/i.test(combined);

  if (isAccidentStory) {
    const accidentPool =
      context?.customOverrides?.topics?.['accidents_collisions'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'accidents_collisions')?.images;
    const pickedAccident = pickFromPool(accidentPool, absHash);
    if (pickedAccident) return pickedAccident;
  }

  // 0.1 Absolute Top Priority: Fire & Inferno in Title or Story Context
  // Whenever the word "fire", "blaze", "inferno", "gutted", or "cylinder blast" appears in the title,
  // strictly and immediately select one of the user-provided real fire & rescue incident images.
  const isFireStory =
    /\b(fire|blaze|inferno|gutted|gutting|cylinder blast|firefighters|fire tenders|massive blaze)\b/i.test(title) ||
    /\b(fire|blaze|inferno|gutted|cylinder blast)\b/i.test(combined);

  if (isFireStory) {
    const firePool =
      context?.customOverrides?.topics?.['fire_emergency'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'fire_emergency')?.images;
    const pickedFire = pickFromPool(firePool, absHash);
    if (pickedFire) return pickedFire;
  }

  // 0.2 Absolute Top Priority: War & Defense in Title or Story Context
  // Whenever words like "war", "military", "army", "defense", "lac", "loc", "line of control",
  // "missile", "drone strike", "airstrike", "artillery", "iaf" appear in the title,
  // strictly and immediately select one of the user-provided real defense & frontline images.
  const isWarStory =
    /\b(war|military|army|defense|defence|lac|loc|line of control|missile|missiles|drone strike|airstrike|artillery|iaf|border clash|frontline|ceasefire violation|shelling|mortar)\b/i.test(title) ||
    /\b(war|military|army|defense|lac|loc|line of control|drone strike|missile)\b/i.test(combined);

  if (isWarStory) {
    const warPool =
      context?.customOverrides?.topics?.['war_defense_conflict'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'war_defense_conflict')?.images;
    const pickedWar = pickFromPool(warPool, absHash);
    if (pickedWar) return pickedWar;
  }

  // 0.3 Crime & Police in Title or Category
  const isCrimeStory =
    /\b(crime|police|fir|arrest|arrests|raid|raids|seized|contraband|narcotics|theft|murder)\b/i.test(title) ||
    category.toLowerCase().includes('crime');
  if (isCrimeStory) {
    const crimePool =
      context?.customOverrides?.topics?.['crime_police'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'crime_police')?.images;
    const pickedCrime = pickFromPool(crimePool, absHash);
    if (pickedCrime) return pickedCrime;
  }

  // 0.4 Fatalities & Mourning in Title
  const isMourningStory =
    /\b(passes away|passed away|demise|mourns|mourning|condolences|mortal remains|tragic demise)\b/i.test(title);
  if (isMourningStory) {
    const mourningPool =
      context?.customOverrides?.topics?.['fatalities_mourning'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'fatalities_mourning')?.images;
    const pickedMourning = pickFromPool(mourningPool, absHash);
    if (pickedMourning) return pickedMourning;
  }

  // 0.45 Explicit Government Circular / Secretariat Orders / Administrative Notifications
  const isSecretariatOrder =
    /\b(civil secretariat|secretariat issues|administrative notification|all deputy commissioners|general administration department|gad order)\b/i.test(title);
  if (isSecretariatOrder) {
    const govtPool =
      context?.customOverrides?.topics?.['government_administration'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'government_administration')?.images;
    const pickedGovt = pickFromPool(govtPool, absHash);
    if (pickedGovt) return pickedGovt;
  }

  // 0.5 Environment & Pollution Tribunal (top priority before district scenery)
  const isEnvStory =
    category.toLowerCase().includes('environ') ||
    /\b(tribunal|dump|dumping|pollution|ngt|wetland|environment|environmental|ecology|ecological|forest|afforestation|deforestation|plantation|greenery|swachh|sanitation)\b/i.test(title);
  if (isEnvStory) {
    const envPool =
      context?.customOverrides?.topics?.['environment_waste_tribunal'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'environment_waste_tribunal')?.images;
    const pickedEnv = pickFromPool(envPool, absHash);
    if (pickedEnv) return pickedEnv;
  }

  // 0.6 Healthcare & Clinical Hospital
  const isHealthStory =
    category.toLowerCase().includes('health') ||
    /\b(hospital|doctors|doctor|surgery|clinic|skims|gmc|patient|medical|healthcare)\b/i.test(title);
  if (isHealthStory) {
    const healthPool =
      context?.customOverrides?.topics?.['healthcare'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'healthcare')?.images;
    const pickedHealth = pickFromPool(healthPool, absHash);
    if (pickedHealth) return pickedHealth;
  }

  // 0.7 Protests, Demonstrations, Strikes & Aspirants Agitations
  const isProtestStory =
    category.toLowerCase().includes('protest') ||
    /\b(protest|protests|protested|protesting|strike|strikes|striking|hunger strike|demonstration|demonstrations|rally|rallies|sit-in|dharna|agitation|agitations|aspirants|jkssb|jkpsc|uproar|sloganeering|placard|boycott|gherao)\b/i.test(title) ||
    /\b(protest|protests|protested|protesting|hunger strike|demonstration|sit-in|dharna|aspirants|jkssb)\b/i.test(combined);
  if (isProtestStory) {
    const protestPool =
      context?.customOverrides?.topics?.['protests_demonstrations'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'protests_demonstrations')?.images;
    const pickedProtest = pickFromPool(protestPool, absHash);
    if (pickedProtest) return pickedProtest;
  }

  // 1. District-First Priority for Development, Infrastructure, Governance & Regional News:
  // If news is not an emergency/event above (e.g. development in Jammu, road project in Doda, civic work in Srinagar),
  // strictly use that district's authentic landscape & landmark photography.
  const matchedDistrictKey =
    normalizeDistrictKey(title) ||
    normalizeDistrictKey(rawDistrict) ||
    normalizeDistrictKey(contentSnippet);

  if (matchedDistrictKey) {
    const districtPool = context?.customOverrides?.districts?.[matchedDistrictKey] || DISTRICT_SCENERY_POOLS[matchedDistrictKey];
    const pickedDistrict = pickFromPool(districtPool, absHash);
    if (pickedDistrict) return pickedDistrict;
  }

  // 1.5 Government Circular / Secretariat Orders (when no specific district scenery matched)
  const isGovtStory =
    category.toLowerCase().includes('govern') ||
    /\b(civil secretariat|secretariat issues|administrative notification|all deputy commissioners|general administration department|gad order)\b/i.test(title);
  if (isGovtStory) {
    const govtPool =
      context?.customOverrides?.topics?.['government_administration'] ||
      THEMATIC_SOCIAL_POOLS.find((p) => p.domain === 'government_administration')?.images;
    const pickedGovt = pickFromPool(govtPool, absHash);
    if (pickedGovt) return pickedGovt;
  }

  // 2. Topic Matching: For stories without a district match (or global/national stories)
  for (const pool of THEMATIC_SOCIAL_POOLS) {
    if (pool.keywords.test(combined)) {
      const poolImages = context?.customOverrides?.topics?.[pool.domain] || pool.images;
      const pickedTopic = pickFromPool(poolImages, absHash);
      if (pickedTopic) return pickedTopic;
    }
  }

  // 3. Geographic Regional Fallback: Match authentic district scenery (Doda, Kishtwar, Srinagar, Jammu, etc.)
  if (matchedDistrictKey) {
    const districtPool = context?.customOverrides?.districts?.[matchedDistrictKey] || DISTRICT_SCENERY_POOLS[matchedDistrictKey];
    const pickedDistrict = pickFromPool(districtPool, absHash);
    if (pickedDistrict) return pickedDistrict;
  }

  // If strict adminPortalOnly mode is enabled, never return external stock URLs (e.g. Unsplash).
  if (adminPortalOnly) {
    const customPoolUrls: string[] = [];
    for (const items of Object.values(context?.customOverrides?.topics || {})) {
      for (const item of items || []) {
        if (isAdminPortalImageUrl(item.url)) customPoolUrls.push(item.url);
      }
    }
    for (const items of Object.values(context?.customOverrides?.districts || {})) {
      for (const item of items || []) {
        if (isAdminPortalImageUrl(item.url)) customPoolUrls.push(item.url);
      }
    }
    if (customPoolUrls.length > 0) {
      return customPoolUrls[absHash % customPoolUrls.length];
    }

    const portalJkImages = JK_AUTHENTIC_SCENIC_POOL.filter((u) => isAdminPortalImageUrl(u));
    if (portalJkImages.length > 0) {
      return portalJkImages[absHash % portalJkImages.length];
    }

    const allPortalDistrictImages = Object.values(DISTRICT_SCENERY_POOLS)
      .flat()
      .map((img) => img.url)
      .filter((u) => isAdminPortalImageUrl(u));
    if (allPortalDistrictImages.length > 0) {
      return allPortalDistrictImages[absHash % allPortalDistrictImages.length];
    }
  }

  // 3. Authentic Inside Jammu & Kashmir Fallback
  // If news is from J&K, strictly pick authentic local scenery (Dal Lake, Chenab Basin, Bhaderwah, Jammu Heritage, Orchards)
  const isJkStory = Boolean(
    matchedDistrictKey ||
    category.toLowerCase().includes('local') ||
    category.toLowerCase().includes('jammu') ||
    category.toLowerCase().includes('kashmir') ||
    category.toLowerCase().includes('chenab') ||
    /\b(jammu|kashmir|srinagar|doda|kishtwar|bhaderwah|ladakh|leh|kargil|pir panjal|chenab|ramban|reasi|udhampur|kathua|samba|rajouri|poonch|anantnag|baramulla|kupwara|pulwama|kulgam|shopian|ganderbal|budgam|bandipora|dal lake|gulmarg|pahalgam|sonamarg|pampore|zoji-la|zojila|j&k)\b/i.test(combined)
  );
  if (isJkStory) {
    const jkIdx = absHash % JK_AUTHENTIC_SCENIC_POOL.length;
    return JK_AUTHENTIC_SCENIC_POOL[jkIdx];
  }

  // 4. General broadsheet & Himalayan Valley Fallback (100% People-Free)
  const fallbackIdx = absHash % GENERAL_BROADSHEET_FALLBACKS.length;
  return GENERAL_BROADSHEET_FALLBACKS[fallbackIdx];
}

export interface ThematicCategoryInfo {
  id: string;
  type: 'topic' | 'district';
  name: string;
  emoji: string;
  description: string;
  keywordsSample: string;
  images: { url: string; label: string }[];
}

export const THEMATIC_CATEGORY_METADATA: Record<
  string,
  { name: string; emoji: string; description: string; keywordsSample: string }
> = {
  war_defense_conflict: {
    name: 'War, Defense & Frontline Conflict',
    emoji: '⚔️',
    description: 'Frontier perimeter, military operations, Line of Control, air defense, border surveillance radar.',
    keywordsSample: 'war, military, army, defense, lac, loc, line of control, missile, drone strike, airstrike',
  },
  talks_diplomacy: {
    name: 'Diplomatic Talks & Peace Summits',
    emoji: '🤝',
    description: 'High-level diplomatic talks, peace summits, bilateral negotiations, round-table delegations.',
    keywordsSample: 'talks, dialogue, summit, peace talks, bilateral, negotiation, treaty, accord, envoy',
  },
  accidents_collisions: {
    name: 'Accidents & Collisions',
    emoji: '🚨',
    description: 'Vehicle crashes, highway pileups, overturned buses, sharp curve mishaps.',
    keywordsSample: 'accident, crash, collision, overturned, road mishap, skidded, plunges',
  },
  fatalities_mourning: {
    name: 'Fatalities & Demise',
    emoji: '🕊️',
    description: 'Solemn condolences, tragic demise, casualties, tributes, loss of life.',
    keywordsSample: 'dies, death, dead, demise, passes away, mourns, condolence, tragic loss',
  },
  crime_police: {
    name: 'Crime & Law Enforcement',
    emoji: '🚔',
    description: 'Police investigations, FIRs, raids, arrests, seized contraband, theft, fraud.',
    keywordsSample: 'crime, police, fir, arrest, raid, seized, contraband, narcotics, theft',
  },
  healthcare: {
    name: 'Healthcare & Medical',
    emoji: '🏥',
    description: 'Hospitals, clinical doctors, patient treatments, medical care, GMC, SKIMS.',
    keywordsSample: 'health, hospital, doctor, medical, patient, surgery, clinic, medicine',
  },
  environment_waste_tribunal: {
    name: 'Environment & Ecology',
    emoji: '🌿',
    description: 'Clean rivers, forest canopy, pollution control, wetland conservation, NGT.',
    keywordsSample: 'dump, waste, garbage, tribunal, pollution, environment, forest, wetland',
  },
  government_administration: {
    name: 'Government & Administration',
    emoji: '🏛️',
    description: 'Civil Secretariat directives, administrative orders, DC notifications, policies.',
    keywordsSample: 'government, administration, secretariat, circular, order, deputy commissioner',
  },
  education_academia: {
    name: 'Education & Academia',
    emoji: '📚',
    description: 'Schools, colleges, universities, board examinations, student results.',
    keywordsSample: 'school, college, university, exam, students, result, curriculum, syllabus',
  },
  judiciary_court: {
    name: 'Judiciary & Courts',
    emoji: '⚖️',
    description: 'High Court, Supreme Court, hearings, bail petitions, legal verdicts.',
    keywordsSample: 'court, high court, judge, bail, verdict, bench, justice, hearing',
  },
  agriculture_saffron: {
    name: 'Agriculture & Saffron',
    emoji: '🍎',
    description: 'Kashmir apple orchards, saffron cultivation, valley crops, horticulture.',
    keywordsSample: 'saffron, pampore, apple, orchard, horticulture, farmer, crops, harvest',
  },
  weather_winter: {
    name: 'Weather & Winter',
    emoji: '❄️',
    description: 'Snowfall, cold wave, blizzard, frost, heavy rainfall, flood advisories.',
    keywordsSample: 'snow, snowfall, winter, chillai kalan, frost, avalanche, rain, flood',
  },
  economy_trade: {
    name: 'Economy & Commerce',
    emoji: '📈',
    description: 'Financial trade, markets, banking, commercial inflation, commodities.',
    keywordsSample: 'economy, economic, trade, market, banking, inflation, finance, commerce',
  },
  transit_highways: {
    name: 'Transit & Infrastructure',
    emoji: '🛣️',
    description: 'NH-44 highway passes, mountain bridges, railways.',
    keywordsSample: 'highway, nh-44, nh-244, railway, bridge, transport, road',
  },
  tunnels: {
    name: 'Tunnels & Mountain Passes',
    emoji: '🚇',
    description: 'Zojila, Z-Morh, Chenani-Nashri, Banihal, and Chattargala highway tunnels.',
    keywordsSample: 'tunnel, tunnels, z-morh, zojila, chenani-nashri, banihal tunnel, breakthrough',
  },
  fire_emergency: {
    name: 'Fire Emergencies',
    emoji: '🔥',
    description: 'Infernos, building fires, cylinder blasts, fire tender rescue operations.',
    keywordsSample: 'fire, blaze, inferno, gutted, cylinder blast, firefighters, rescue',
  },
  protests_demonstrations: {
    name: 'Protests & Demonstrations',
    emoji: '✊',
    description: 'Public rallies, aspirant agitations, sit-ins, strikes, and assembly uproars.',
    keywordsSample: 'protest, strike, demonstration, rally, sit-in, dharna, aspirants, jkssb, uproar',
  },
  global_national_wire: {
    name: 'National & Global Wire',
    emoji: '🌐',
    description: 'Diplomacy, United Nations, geopolitics, Union Cabinet national dispatches.',
    keywordsSample: 'international, diplomacy, united nations, national, union cabinet, policy',
  },
};

export const DISTRICT_METADATA: Record<string, { name: string; emoji: string; description: string; keywordsSample?: string }> = {
  doda: {
    name: 'Chenab Valley (Doda, Kishtwar & Ramban)',
    emoji: '🏔️',
    description: 'Doda, Bhaderwah, Kishtwar, Marwah, Ramban & Banihal mountain corridors and Chenab basin.',
    keywordsSample: 'doda, bhaderwah, kishtwar, marwah, ramban, banihal, chenab valley',
  },
  rajouri: { name: 'Rajouri & Pir Panjal', emoji: '🌲', description: 'Pir Panjal mountain range, highland valleys.', keywordsSample: 'rajouri, pir panjal, nowshera' },
  jammu: {
    name: 'Jammu, Reasi & Poonch',
    emoji: '🏰',
    description: 'Jammu, Udhampur, Katra, Akhnoor, Samba, Mansar, Reasi (Chenab Bridge) & Poonch (Mughal Road).',
    keywordsSample: 'jammu, udhampur, katra, akhnoor, samba, mansar, reasi, chenab bridge, poonch, mughal road',
  },
  kashmir_valley: {
    name: 'Kashmir Valley & Srinagar (Dal Lake)',
    emoji: '🚤',
    description: 'Srinagar, Dal Lake, Zabarwan foothills, apple orchards, waterways, and valley districts.',
    keywordsSample: 'srinagar, dal lake, zabarwan, kashmir valley, anantnag, baramulla, kupwara, gulmarg, pahalgam',
  },
  ladakh: { name: 'Ladakh & Leh', emoji: '🏔️', description: 'Glacial trans-Himalayan peaks and high-altitude cold plateau.', keywordsSample: 'ladakh, leh, kargil, zanskar' },
};

const COMBINED_SUB_DISTRICTS: Record<string, string[]> = {
  doda: ['kishtwar', 'ramban'],
  jammu: ['reasi', 'poonch'],
  kashmir_valley: ['srinagar'],
};
const HIDDEN_COMBINED_DISTRICT_KEYS = new Set(['kishtwar', 'ramban', 'reasi', 'poonch', 'srinagar']);

/**
 * Returns the full catalog of configurable thematic and district visual asset pools,
 * merging curated defaults with any user-saved overrides.
 */
export function getThematicCatalog(
  userOverrides?: {
    topics?: Record<string, { url: string; label: string }[]>;
    districts?: Record<string, { url: string; label: string }[]>;
    customCategories?: Record<
      string,
      { name: string; emoji?: string; description?: string; keywordsSample?: string; type?: 'topic' | 'district' }
    >;
  } | null
): ThematicCategoryInfo[] {
  const result: ThematicCategoryInfo[] = [];
  const seenIds = new Set<string>();

  // 1. Topics
  for (const pool of THEMATIC_SOCIAL_POOLS) {
    seenIds.add(pool.domain);
    const meta = THEMATIC_CATEGORY_METADATA[pool.domain] || {
      name: pool.domain,
      emoji: '📰',
      description: 'News topic background pool.',
      keywordsSample: '',
    };

    const images = userOverrides?.topics?.[pool.domain] || pool.images;

    result.push({
      id: pool.domain,
      type: 'topic',
      name: meta.name,
      emoji: meta.emoji,
      description: meta.description,
      keywordsSample: meta.keywordsSample,
      images,
    });
  }

  // 2. Districts (combining sub-districts into unified regional pools)
  for (const [key, defaultImages] of Object.entries(DISTRICT_SCENERY_POOLS)) {
    if (HIDDEN_COMBINED_DISTRICT_KEYS.has(key)) continue;
    seenIds.add(key);
    const meta = DISTRICT_METADATA[key] || {
      name: key.toUpperCase(),
      emoji: '📍',
      description: `Scenic regional landscape for ${key}.`,
    };

    const mergedImages = [...(userOverrides?.districts?.[key] || defaultImages)];
    for (const subKey of COMBINED_SUB_DISTRICTS[key] || []) {
      const subImages = userOverrides?.districts?.[subKey];
      if (subImages && subImages.length > 0) {
        mergedImages.push(...subImages);
      }
    }
    const seenUrls = new Set<string>();
    const images = mergedImages.filter((img) => {
      const u = (img?.url || '').trim();
      if (!u || seenUrls.has(u)) return false;
      seenUrls.add(u);
      return true;
    });

    result.push({
      id: key,
      type: 'district',
      name: meta.name,
      emoji: meta.emoji,
      description: meta.description,
      keywordsSample: meta.keywordsSample || key,
      images,
    });
  }

  // 3. User-created custom categories
  if (userOverrides?.customCategories) {
    for (const [id, customMeta] of Object.entries(userOverrides.customCategories)) {
      if (seenIds.has(id)) continue;
      const catType = customMeta.type === 'district' ? 'district' : 'topic';
      const images =
        catType === 'district'
          ? userOverrides.districts?.[id] || []
          : userOverrides.topics?.[id] || [];
      result.push({
        id,
        type: catType,
        name: customMeta.name || id,
        emoji: customMeta.emoji || (catType === 'district' ? '📍' : '🖼️'),
        description: customMeta.description || 'Custom visual asset category.',
        keywordsSample: customMeta.keywordsSample || id,
        images,
      });
    }
  }

  return result;
}
