// Dans les tests, EpsDialog (fenêtres maison) renvoie vers les alert/confirm simulés du contexte,
// lus au moment de l'appel : un test peut donc remplacer confirm après coup.
module.exports = ctx => {
  ctx.EpsDialog = {
    alert: message => Promise.resolve(typeof ctx.alert === 'function' ? ctx.alert(message) : undefined),
    confirm: message => Promise.resolve(typeof ctx.confirm === 'function' ? ctx.confirm(message) : true)
  };
  return ctx;
};
