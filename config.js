// ============================================================
//  EVENT SETTINGS — edit this file to change prices, seats,
//  menu items or contact numbers. Restart the app after editing.
// ============================================================

module.exports = {
  event: {
    title: 'Malam Santai Bersama Bella Astillah',
    dateText: 'Isnin, 7 Disember 2026',
    timeText: 'Bermula 6 petang',
    venue: 'Kopi Saigon X Nasi Kak Wok Jeeharris, Ranau',
    // Bookings close automatically at this time (Malaysia time, UTC+8).
    // The admin can also open/close bookings by hand in the admin page.
    closesAt: '2026-12-07T17:00:00+08:00',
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
      // Rows follow the seat plan: Santai 1 = S01–S24, Santai 2 = S25–S48, 6 seats per row
      sections: [
        { name: 'Santai 1', rows: [[1, 6], [7, 12], [13, 18], [19, 24]] },
        { name: 'Santai 2', rows: [[25, 30], [31, 36], [37, 42], [43, 48]] },
      ],
      maxPerBooking: 10,
    },
    PREMIUM: {
      label: 'Premium',
      price: 50,
      unit: 'seorang',
      perks: ['Kerusi glamping', '1 set makanan + 1 minuman'],
      seatPrefix: 'P',
      // Premium 1 = P01–P16, Premium 2 = P17–P32, 8 seats per row
      sections: [
        { name: 'Premium 1', rows: [[1, 8], [9, 16]] },
        { name: 'Premium 2', rows: [[17, 24], [25, 32]] },
      ],
      maxPerBooking: 10,
    },
    VIP: {
      label: 'Meja VIP',
      price: 280,
      unit: 'meja',
      perks: ['5 orang setiap meja', 'Tempat duduk di dalam restoran', '5 set makanan + 5 minuman'],
      seatPrefix: 'V',
      paxPerTable: 5,
      sections: [{ name: 'VIP (dalam kedai)', rows: [[1, 4]] }],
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
