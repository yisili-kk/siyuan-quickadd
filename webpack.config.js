const path = require("path");
const CopyPlugin = require("copy-webpack-plugin");
const MiniCssExtractPlugin = require("mini-css-extract-plugin");
const { EsbuildPlugin } = require("esbuild-loader");
const ZipPlugin = require("zip-webpack-plugin");

module.exports = (_env, argv) => {
  const production = argv.mode === "production";

  const plugins = [
    new MiniCssExtractPlugin({
      filename: production ? "dist/index.css" : "index.css",
    }),
    new CopyPlugin({
      patterns: production
        ? [
            { from: "plugin.json", to: "dist/plugin.json" },
            { from: "icon.png", to: "dist/icon.png" },
            { from: "preview.png", to: "dist/preview.png" },
            { from: "src/i18n", to: "dist/i18n" },
          ]
        : [{ from: "src/i18n", to: "i18n" }],
    }),
  ];

  if (production) {
    plugins.push(
      new ZipPlugin({
        filename: "package.zip",
        include: [/dist/],
        pathMapper: (assetPath) => assetPath.replace("dist/", ""),
      }),
    );
  }

  return {
    mode: argv.mode || "development",
    watch: !production,
    devtool: production ? false : "eval-source-map",
    entry: {
      [production ? "dist/index" : "index"]: "./src/index.ts",
    },
    output: {
      filename: "[name].js",
      path: path.resolve(__dirname),
      library: {
        type: "commonjs2",
      },
    },
    externals: {
      siyuan: "siyuan",
    },
    resolve: {
      extensions: [".ts", ".js", ".css", ".json"],
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          include: [path.resolve(__dirname, "src")],
          loader: "esbuild-loader",
          options: {
            target: "es2020",
          },
        },
        {
          test: /\.css$/,
          include: [path.resolve(__dirname, "src")],
          use: [MiniCssExtractPlugin.loader, "css-loader"],
        },
      ],
    },
    optimization: {
      minimize: production,
      minimizer: [new EsbuildPlugin()],
    },
    plugins,
  };
};
