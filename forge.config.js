module.exports = {
  packagerConfig: {
    asar: true,
    icon: "assets/loomline",
    appBundleId: "com.russo1337.loomline",
    ignore: [
      /^\/(src|tests|tools|out|\.github|\.git)(\/|$)/,
      /^\/node_modules\/(?!electron-squirrel-startup|debug|ms)/,
    ],
    extendInfo: {
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: "Loomline Project",
          CFBundleTypeExtensions: ["loomline"],
          CFBundleTypeRole: "Editor",
        },
      ],
    },
  },
  makers: [
    {
      name: "@electron-forge/maker-zip",
      platforms: ["darwin", "linux", "win32"],
    },
    {
      name: "@electron-forge/maker-squirrel",
      config: { name: "Loomline", setupIcon: "assets/loomline.ico" },
    },
    {
      name: "@electron-forge/maker-deb",
      config: {
        options: {
          maintainer: "Loomline contributors",
          icon: "assets/loomline.png",
          homepage: "https://github.com/russo1337/loomline",
        },
      },
    },
  ],
};
