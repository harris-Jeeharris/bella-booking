// ============================================================
//  EVENT SETTINGS — edit this file to change prices, seats,
//  menu items or contact numbers. Restart the app after editing.
// ============================================================

// Seat filling: lots are filled one by one in the order listed. Lots marked `last: true`
// (beside the shop) are only used after every other lot of that package is full.
module.exports = {
  event: {
    title: 'Malam Santai Bersama Bella Astillah',
    dateText: 'Isnin, 7 Disember 2026',
    timeText: 'Bermula 6 petang',
    venue: 'Kopi Saigon X Nasi Kak Wok Jeeharris, Ranau',
    // Bookings close automatically at this time (Malaysia time, UTC+8).
    // The admin can also open/close bookings by hand in the admin page.
    closesAt: '2026-12-07T21:00:00+08:00',
  },

  // WhatsApp number for customers (digits only, with country code)
  whatsapp: '60128049225',
  whatsappDisplay: '+60 12-804 9225',

  // Booking ID prefix, e.g. MSB-7K3Q
  idPrefix: 'MSB',

  packages: {
    SANTAI: {
      label: 'Santai',
      price: 35,
      unit: 'seorang',
      perks: ['Kerusi biasa', '1 set makanan + 1 minuman'],
      seatPrefix: 'S',
      // Seat plan 7 Dec (68 seats). S01–S48 unchanged; S49–S68 added beside the shop (rows of 10).
      sections: [
        { name: 'Santai 1', rows: [[1, 6], [7, 12], [13, 18], [19, 24]] },
        { name: 'Santai 2', rows: [[25, 30], [31, 36], [37, 42], [43, 48]] },
        { name: 'Santai 3 (tepi kedai)', rows: [[49, 58], [59, 68]], last: true },
      ],
      maxPerBooking: 10,
    },
    PREMIUM: {
      label: 'Premium',
      price: 50,
      unit: 'seorang',
      perks: ['Kerusi glamping', '1 set makanan + 1 minuman'],
      seatPrefix: 'P',
      // Seat plan 7 Dec (74 seats). Existing numbers keep their number; layout follows the new plan.
      // Premium 1 = P01–P18 and Premium 2 = P19–P36 in columns of 3; P37–P44 kaki lima (pairs);
      // P45–P74 beside the shop (rows of 10).
      sections: [
        { name: 'Premium 1', rows: [[1, 3], [4, 6], [7, 9], [10, 12], [13, 15], [16, 18]] },
        { name: 'Premium 2', rows: [[19, 21], [22, 24], [25, 27], [28, 30], [31, 33], [34, 36]] },
        { name: 'Premium kaki lima', rows: [[37, 38], [39, 40], [41, 42], [43, 44]] },
        { name: 'Premium tepi kedai', rows: [[45, 54], [55, 64], [65, 74]], last: true },
      ],
      maxPerBooking: 10,
    },
    VIP: {
      label: 'Meja VIP',
      price: 280,
      unit: 'meja',
      perks: ['5 orang setiap meja', 'Meja VIP khas', '5 set makanan + 5 minuman'],
      seatPrefix: 'V',
      paxPerTable: 5,
      // 11 tables. V1–V3 kaki lima facing Bella, V4–V9 inside the shop, V10–V11 beside the shop.
      sections: [
        { name: 'VIP hadapan Bella (kaki lima)', rows: [[1, 3]] },
        { name: 'VIP dalam kedai', rows: [[4, 6], [7, 9]] },
        { name: 'VIP tepi kedai', rows: [[10, 11]], last: true },
      ],
      maxPerBooking: 4,
    },
  },

  menu: {
    food: [
      'Nasi Kak Wok Sotong Crispy',
      'Nasi Kak Wok Ayam Goreng',
      'Nasi Kak Wok Ayam Merah',
      'Nasi Kak Wok Daging Dendeng',
      'Nasi Kak Wok Paru Goreng Berlado',
      'Nasi Kak Wok Telur Mata Sambal',
    ],
    drinks: {
      'Coffee Series': [
        'Kopi Hitam', 'Kopi Saigon', 'Kopi Latte', 'Kopi Vanilla',
        'Kopi Mocha', 'Kopi Caramel', 'Kopi Buttercream', 'Kopi Butterscotch',
      ],
      'Non-Coffee Series': [
        'Creamy Taro', 'Peach Tea', 'Milk Tea', 'Jasmine Milk Tea', 'Coconut Milk Tea',
        'Matcha Original', 'Matcha Coconut', 'Matcha Strawberry', 'Matcha Taro',
        'Chocolate Original', 'Chocolate Caramel', 'Chocolate Strawberry',
      ],
    },
  },
};
