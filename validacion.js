function tieneSoloDigitos(numero, longitud) {
  return typeof numero === 'string' && new RegExp(`^\\d{${longitud}}$`).test(numero);
}

function tieneProvinciaValida(numero) {
  const provincia = Number(numero.slice(0, 2));
  return (provincia >= 1 && provincia <= 24) || provincia === 30;
}

function calcularModulo10(digitos) {
  const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  const suma = coeficientes.reduce((total, coeficiente, index) => {
    const producto = Number(digitos[index]) * coeficiente;
    return total + (producto >= 10 ? producto - 9 : producto);
  }, 0);
  const residuo = suma % 10;
  return residuo === 0 ? 0 : 10 - residuo;
}

function calcularModulo11(digitos, coeficientes) {
  const suma = coeficientes.reduce((total, coeficiente, index) => {
    return total + Number(digitos[index]) * coeficiente;
  }, 0);
  const residuo = suma % 11;
  return residuo === 0 ? 0 : 11 - residuo;
}

function validarCedula(numero) {
  if (!tieneSoloDigitos(numero, 10)) return false;
  if (!tieneProvinciaValida(numero)) return false;
  if (Number(numero[2]) > 5) return false;

  return calcularModulo10(numero.slice(0, 9)) === Number(numero[9]);
}

function validarRucPersonaNatural(numero) {
  return validarCedula(numero.slice(0, 10));
}

function validarRucSociedadPrivada(numero) {
  const verificador = calcularModulo11(numero.slice(0, 9), [4, 3, 2, 7, 6, 5, 4, 3, 2]);
  return verificador === Number(numero[9]);
}

function validarRucEntidadPublica(numero) {
  const verificador = calcularModulo11(numero.slice(0, 8), [3, 2, 7, 6, 5, 4, 3, 2]);
  return verificador === Number(numero[8]);
}

function validarRuc(numero) {
  if (!tieneSoloDigitos(numero, 13)) return false;
  if (!tieneProvinciaValida(numero)) return false;
  if (Number(numero.slice(10, 13)) < 1) return false;

  const tercerDigito = Number(numero[2]);
  if (tercerDigito <= 5) return validarRucPersonaNatural(numero);
  if (tercerDigito === 6) return validarRucEntidadPublica(numero);
  if (tercerDigito === 9) return validarRucSociedadPrivada(numero);
  return false;
}

module.exports = {
  validarCedula,
  validarRuc,
};
