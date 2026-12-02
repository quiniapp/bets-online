// Sección navideña del home de jugadores: se activa/desactiva desde el panel y
// lleva su propia lista de juegos (en orden). Vive en casino_settings como el
// resto de la personalización del lobby.

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('casino_settings', 'christmas_promo', {
      type: Sequelize.JSONB,
      allowNull: false,
      defaultValue: { enabled: false, title: 'Especial Navidad', gameIds: [] }
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('casino_settings', 'christmas_promo');
  }
};
