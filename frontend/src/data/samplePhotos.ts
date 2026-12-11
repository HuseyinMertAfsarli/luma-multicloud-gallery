import type { Category, Photo, PhotoCredit } from '../types/gallery'

const commons = 'https://commons.wikimedia.org/wiki/File:'

interface Sample {
  id: string
  title: string
  photographer: string
  location: string
  description: string
  alt: string
  category: Category
  file: string
  license: string
  licensePath: string
}

const samples: Sample[] = [
  {
    id: 'braies',
    title: 'Stillness in the Dolomites',
    photographer: 'David Stewart',
    location: 'Lago di Braies, Italy',
    description: 'The cliffs of the Dolomites and the trees at their feet meet again in the still waters of Lago di Braies.',
    alt: 'A person in a red jacket beside Lago di Braies, with Dolomite peaks and evergreen trees reflected in the water',
    category: 'Nature',
    file: 'Lago_di_Braies_in_the_Dolomites.jpg',
    license: 'CC BY 2.0',
    licensePath: 'licenses/by/2.0/',
  },
  {
    id: 'namib',
    title: 'Where the Sand Turns Red',
    photographer: 'Winfried Bruenken (Amrum)',
    location: 'Sossusvlei, Namibia',
    description: 'The ridges of Sossusvlei trace a shifting line between russet sand and the deep shadows of the Namib.',
    alt: 'Overlapping orange dunes with sharp ridgelines and deep shadows',
    category: 'Travel',
    file: 'Sossusvlei_sand_dunes.jpg',
    license: 'CC BY-SA 2.5',
    licensePath: 'licenses/by-sa/2.5/',
  },
  {
    id: 'kyoto',
    title: 'Under the Kyoto Sky',
    photographer: 'Tomomarusan',
    location: 'Kyoto, Japan',
    description: 'A view down a narrow street in Higashiyama toward the five-story Yasaka Pagoda.',
    alt: 'The illuminated Yasaka Pagoda rising above a narrow Kyoto street at night',
    category: 'Street',
    file: 'Yasakanoto_Hokanji-temple_Kyoto.jpg',
    license: 'CC BY 2.5',
    licensePath: 'licenses/by/2.5/',
  },
  {
    id: 'tomar',
    title: 'A Doorway in Tomar',
    photographer: 'Alvesgaspar',
    location: 'Tomar, Portugal',
    description: 'Carved stone surrounds the entrance to a spiral staircase at the Convent of Christ in Tomar.',
    alt: 'Ornately carved stone doorway leading to a spiral staircase in the Convent of Christ',
    category: 'Architecture',
    file: 'Convento_Cristo_December_2008-2a.jpg',
    license: 'CC BY-SA 3.0',
    licensePath: 'licenses/by-sa/3.0/',
  },
  {
    id: 'fox',
    title: 'A Fox at Rest',
    photographer: 'Pexels',
    location: '',
    description: 'A red fox curls up on a tree stump, eyes closed and its coat catching the light.',
    alt: 'A sleeping red fox curled up on a tree stump',
    category: 'Animals',
    file: 'Fox-g2ad692262_1920.jpg',
    license: 'CC0 1.0',
    licensePath: 'publicdomain/zero/1.0/',
  },
  {
    id: 'portrait',
    title: 'In the Reflection',
    photographer: 'Wendelin Jacober',
    location: '',
    description: 'A portrait of Sheila in black and white, with pale reflections obscuring part of her face.',
    alt: 'Black-and-white portrait of a woman looking toward the camera through bright reflections',
    category: 'Portrait',
    file: 'Black_%26_White_Portrait.jpg',
    license: 'CC0 1.0',
    licensePath: 'publicdomain/zero/1.0/',
  },
  {
    id: 'skogafoss',
    title: 'White Water',
    photographer: 'Nataliar77',
    location: 'Skógafoss, Iceland',
    description: 'In this monochrome view near Skógafoss, visitors cross the gravel as mist drifts past the cliffs.',
    alt: 'Visitors walk along a dark gravel bank below misty cliffs near Skógafoss in Iceland',
    category: 'Nature',
    file: 'Iceland_Sk%C3%B3gafoss.jpg',
    license: 'CC BY 4.0',
    licensePath: 'licenses/by/4.0/',
  },
  {
    id: 'espresso',
    title: 'The First Cup',
    photographer: 'Demion',
    location: '',
    description: 'An espresso and scattered coffee beans make a small still life.',
    alt: 'A cup of espresso beside scattered roasted coffee beans',
    category: 'Other',
    file: 'Espresso_still_life.jpg',
    license: 'CC BY 2.0',
    licensePath: 'licenses/by/2.0/',
  },
]

function getCredit(sample: Sample): PhotoCredit {
  return {
    source: commons + sample.file,
    license: sample.license,
    licenseUrl: 'https://creativecommons.org/' + sample.licensePath,
  }
}

export const featuredStory = {
  id: samples[0].id,
  title: samples[0].title,
  photographer: samples[0].photographer,
  location: samples[0].location,
  alt: samples[0].alt,
  image: `${import.meta.env.BASE_URL}photos/braies.jpg`,
}

export const featuredIds = ['namib', 'kyoto', 'tomar']

export const samplePhotos: Photo[] = samples.map((sample, index) => ({
  id: sample.id,
  userId: `sample-${sample.id}`,
  photographer: sample.photographer,
  title: sample.title,
  description: sample.description,
  alt: sample.alt,
  category: sample.category,
  image: `${import.meta.env.BASE_URL}photos/${sample.id}.jpg`,
  likeCount: 0,
  liked: false,
  status: 'ready',
  createdAt: new Date(Date.UTC(2026, 5, 18 - index, 12)).toISOString(),
  credit: getCredit(sample),
}))
