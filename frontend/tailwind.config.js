module.exports = {
  content: ['./src/**/*.jsx', './src/template.html'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT:'#111B2E', 700:'#1B2B4B' },
        ink:'#12151C', muted:'#5A6070', sand:'#F4F3F0', line:'#E8E5DF',
        gold: { DEFAULT:'#C9A96E', dark:'#9A7432', light:'#DFC694' },
      },
      fontFamily: {
        sans:['"Plus Jakarta Sans"','system-ui','-apple-system','"Segoe UI"','sans-serif'],
        serif:['"Playfair Display"','Georgia','serif'],
      },
      boxShadow: {
        card:'0 1px 2px rgba(17,27,46,.04), 0 14px 34px -16px rgba(17,27,46,.20)',
        pop:'0 24px 70px -20px rgba(17,27,46,.45)',
        glow:'0 0 0 3px rgba(201,169,110,.35), 0 10px 30px -8px rgba(201,169,110,.45)',
      },
    },
  },
  plugins: [],
};
