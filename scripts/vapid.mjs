import webpush from "web-push";
const k = webpush.generateVAPIDKeys();
console.log("VAPID_PUBLIC_KEY=" + k.publicKey);
console.log("VAPID_PRIVATE_KEY=" + k.privateKey);
console.log(
  "Guarda la clave privada SOLO como variable de entorno del servidor.",
);
