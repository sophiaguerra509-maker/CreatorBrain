# CreatorBrain · Etapa 4.3

- Sustituido el frasco genérico por la ilustración proporcionada por la usuaria.
- Sustituido el fondo genérico del tablero por la imagen de corcho proporcionada.
- Lluvia de ideas queda únicamente como pestaña integrada en Calendario; se retiró la navegación independiente.
- Eliminada la interfaz y las rutas del asistente conversacional de IA. Se conserva el uso de IA para clasificar noticias del Newsletter si `OPENAI_API_KEY` está configurada.
- El guardado del perfil utiliza upsert por ID y verifica que Supabase confirme el registro; las fotografías siguen guardándose en el bucket privado `profile-photos` y se sirven con URL firmada al cargar el perfil.
- No se eliminaron tablas ni registros de Supabase.
