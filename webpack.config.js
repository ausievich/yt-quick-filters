const path = require('path');
const webpack = require('webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (env = {}) => {
  const analyticsEnabled = env.analytics === true || env.analytics === 'true';

  return {
    entry: {
      content: './src/content.tsx',
      popup: './src/components/Popup.tsx',
      background: './src/background.ts',
    },
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: '[name].js',
      clean: true,
    },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          test: /\.css$/i,
          use: [MiniCssExtractPlugin.loader, 'css-loader'],
        },
      ],
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
    },
    plugins: [
      new webpack.DefinePlugin({
        __YTQF_ANALYTICS_ENABLED__: JSON.stringify(analyticsEnabled),
      }),
      new MiniCssExtractPlugin({
        filename: '[name].css',
      }),
    ],
    optimization: {
      splitChunks: false,
    },
    mode: 'production',
    devtool: false,
  };
};
