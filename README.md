# The Aethercrypt: Crowfeed — Identity Update v1.5

## Abrir el proyecto
1. Descomprime el ZIP.
2. Abre la carpeta en Visual Studio Code.
3. Instala Live Server (Ritwick Dey).
4. Clic derecho en `index.html` → Open with Live Server.

## Novedades
- Adjuntar imágenes y vídeos a publicaciones.
- Subir avatar y banner desde el dispositivo.
- Tipografías y redondez de tarjetas personalizables.
- Emojis rápidos, hashtags y menciones visuales.
- Fijar y desfijar publicaciones en el perfil.
- Comentarios y respuestas a comentarios en hilos.
- Mensajes privados simulados entre identidades del mismo navegador.
- Copias de seguridad JSON.

## Límites
Es un simulador local, no una red social online. Las conversaciones solo existen entre personajes creados en este navegador. “Público” significa visible dentro del simulador; “privado” solo se oculta en la interfaz a las otras identidades. No es seguridad real frente a alguien con acceso al navegador.

Los datos se guardan en localStorage, que tiene un límite reducido. Las imágenes se comprimen automáticamente. Los vídeos deben pesar como máximo 1,5 MB. Exporta copias de seguridad con frecuencia y no guardes información sensible.
