# Connect post media placement evidence

These browser captures render the existing React `ConnectPostMedia` component from `ConnectHomeV2.jsx` inside a temporary test fixture using the existing C01/C02 post-card CSS. The fixture is clearly labeled, uses generated local images, and has no authenticated session or live Connect data.

The fixture was used to check the existing media slot order (author → media → caption → actions), primary-first gallery navigation, keyboard focus, loading and decode-error states, and horizontal overflow at 390×844, 768×1024, 1280×800, and 1440×900 in Light and Dark modes. It does not prove authenticated feed, media permission, or backend acceptance.

## Approved visual baseline

- C01 Connect Home, 390px: [approved screenshot](https://drive.google.com/file/d/1Oxkaj1AD6-wXHFFXZQbsYDMESSgwjHU6/view)
- C02 Connect Post: [approved screenshot](https://drive.google.com/file/d/1Bzgwfigrr9PRGNUCY7NJoiEC06WyWp9I/view)

Both references show a single media item in the standard post card; they confirm placement but do not specify multi-image gallery controls. Arrows and the item counter are shown only when a post has more than one accepted media item.

`verification.json` records the responsive and interaction checks. Test fixture images and temporary HTML/JS harness files were removed after capture.
