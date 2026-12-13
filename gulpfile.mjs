import path from 'node:path';
import gulp from 'gulp';
import browserSyncLib from 'browser-sync';
import * as dartSass from 'sass';
import gulpSass from 'gulp-sass';
import autoprefixer from 'gulp-autoprefixer';
import cssmin from 'gulp-clean-css';
import concat from 'gulp-concat';
import uglify from 'gulp-uglify';
import postcss from 'gulp-postcss';
import reporter from 'postcss-reporter';
import syntaxScss from 'postcss-scss';
import stylelint from 'stylelint';
import stylistic from '@stylistic/stylelint-plugin';
import newer from 'gulp-changed';
import { deleteAsync } from 'del';
import merge from 'ordered-read-streams';

const sass = gulpSass(dartSass);
const browserSync = browserSyncLib.create();

// Dart Sass: also resolve imports like "./node_modules/susy/..." from the project root
const sassOptions = { loadPaths: ['scss', process.cwd()] };

// Formatting rules moved out of stylelint core into @stylistic/stylelint-plugin
const STYLE = '@stylistic/';
const stylelintConfig = {
    plugins: [stylistic],
    rules: {
        'block-no-empty': true,
        'color-no-invalid-hex': true,
        'function-url-quotes': 'always',
        'media-feature-name-no-vendor-prefix': true,
        'property-no-vendor-prefix': true,
        'value-no-vendor-prefix': true,
        [STYLE + 'declaration-colon-space-after']: 'always',
        [STYLE + 'declaration-colon-space-before']: 'never',
        [STYLE + 'function-comma-space-after']: 'always',
        [STYLE + 'media-feature-colon-space-after']: 'always',
        [STYLE + 'media-feature-colon-space-before']: 'never',
        [STYLE + 'max-empty-lines']: 5,
        [STYLE + 'number-no-trailing-zeros']: true,
        // replaces the removed "block-no-single-line" rule
        [STYLE + 'block-opening-brace-newline-after']: 'always',
        [STYLE + 'block-closing-brace-newline-before']: 'always',
        [STYLE + 'declaration-block-trailing-semicolon']: 'always',
        [STYLE + 'selector-list-comma-space-before']: 'never',
        [STYLE + 'string-quotes']: 'double',
    }
};

/**
 * When a file is deleted from the source folder, delete its copy in the output folder
 */
function mirrorDeletes(watcher, from, to) {
    watcher.on('unlink', function (filepath) {
        const relative = path.relative(path.normalize(from), path.normalize(filepath));
        return deleteAsync(path.join(to, relative));
    });
}

const browsers = { overrideBrowserslist: ['last 5 versions', '> 5%', 'ie 9'], cascade: true };

/**
 * Lint scss
 */
gulp.task('scss-lint', function () {
    const processors = [
        stylelint({ config: stylelintConfig }),
        reporter({ clearReportedMessages: true })
    ];

    return gulp.src([
        'dev/sass/*.scss', 'dev/sass/**/*.scss',
        // Ignore linting vendor assets
        '!dev/sass/_settings.scss', '!dev/sass/_components.ie-specific.scss', '!dev/sass/_shame.scss', '!dev/sass/_tools.scss', '!dev/sass/lib/*.scss', '!dev/sass/bootstrap/*.scss', '!dev/sass/bootstrap/mixins/*.scss'
    ], { allowEmpty: true })
        .pipe(postcss(processors, { syntax: syntaxScss }));
});

/**
 * Compile files from scss
 */
gulp.task('sass', gulp.series('scss-lint', function compileSass() {
    const scssStream = gulp.src(['dev/sass/styles.scss'], { sourcemaps: true })
        .pipe(sass(sassOptions).on('error', function (err) {
            browserSync.notify(err.message);
            sass.logError.call(this, err);
        }))
        .pipe(autoprefixer(browsers))
        .pipe(gulp.dest('dev/css/'));

    const cssStream = gulp.src(['dev/css/ie10-viewport-bug-workaround.css'], { allowEmpty: true, sourcemaps: true });

    return merge([scssStream, cssStream])
        .pipe(concat('styles.css'))
        .pipe(gulp.dest('public/css/', { sourcemaps: '.' }))
        .pipe(browserSync.stream());
}));

gulp.task('css-concat', gulp.series('sass', function cssConcat() {
    return gulp.src(['dev/css/ie10-viewport-bug-workaround.css', 'dev/css/styles.css'], { allowEmpty: true })
        .pipe(concat('global.css'))
        .pipe(gulp.dest('dev/css/'));
}));

gulp.task('sass-prod', function () {
    return gulp.src(['dev/sass/styles.scss'])
        .pipe(sass(sassOptions).on('error', sass.logError))
        .pipe(autoprefixer(browsers))
        .pipe(cssmin())
        .pipe(gulp.dest('dev/css/'));
});

/**
 * Minify custom js scripts
 */
gulp.task('scripts', function () {
    return gulp.src(['dev/js/lib/jquery-3.8.0.min.js', 'dev/js/lib/jquery-migrate-3.6.0.min.js', 'dev/js/lib/bootstrap.min.js', 'dev/js/lib/ie10-viewport-bug-workaround.js', 'dev/js/lib/rem.js', 'dev/js/init.js'])
        .pipe(concat('app.min.js'))
        .pipe(gulp.dest('public/js/'))
        .pipe(browserSync.stream());
});

gulp.task('scripts-prod', function () {
    return gulp.src('dev/js/app.min.js', { allowEmpty: true })
        .pipe(uglify())
        .pipe(newer('public/js/'))
        .pipe(gulp.dest('public/js/'));
});

/**
 * Reload page when views change
 */
gulp.task('views', gulp.series('sass', function copyCss() {
    return gulp.src(['dev/css/styles.css'])
        .pipe(newer('public/css/'))
        .pipe(gulp.dest('public/css/'))
        .pipe(browserSync.stream());
}));

gulp.task('copy-files', function () {
    return gulp.src(['dev/*', '!dev/{sass,sass/**}'], { encoding: false })
        .pipe(gulp.dest('public/'));
});

gulp.task('sync', function () {
    return gulp.src(['dev/*', 'dev/**/*', '!dev/{sass,sass/**}', '!dev/js/{init.js,lib/**}'], { encoding: false })
        .pipe(newer('public/'))
        .pipe(gulp.dest('public/'))
        .pipe(browserSync.stream());
});

/**
 * Launch the Server
 */
gulp.task('browser-sync', gulp.series('sync', function serve(done) {
    browserSync.init({
        // Change as required
        server: {
            baseDir: 'public/'
        }
    });
    done();
}));

/**
 * Watch scss files for changes & recompile
 * Watch views folder for changes and reload BrowserSync
 */
gulp.task('watch', function () {
    gulp.watch(['dev/sass/*.scss', 'dev/sass/**/*.scss'], gulp.series('sass'));
    gulp.watch(['dev/js/**/*'], gulp.series('scripts'));
    gulp.watch(['dev/images/*', 'dev/images/**/*'], gulp.series('sync'));
    gulp.watch(['dev/fonts/*'], gulp.series('sync'));
    gulp.watch(['dev/*.html'], gulp.series('sync'));

    const watcher = gulp.watch(['dev/*', 'dev/**/*', '!dev/{sass,sass/**}', '!dev/css/styles.css', '!dev/css/global.css.map', '!dev/js/init.js']);
    mirrorDeletes(watcher, 'dev', 'public');
});

/**
 * Default task, running just `gulp` will compile the sass,
 * compile the scripts, launch BrowserSync & watch files.
 */
gulp.task('default', gulp.parallel('browser-sync', 'watch'));
gulp.task('build', gulp.parallel('sass-prod', 'scripts-prod'));
