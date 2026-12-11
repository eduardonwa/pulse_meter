<head>
    <x-google-tag />
    
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    
    <title>{{ $title }}</title>
    
    @php
        $currentUrl = url()->current();
    @endphp

    <meta name="description" content="{{ $description }}">

    <meta property="og:type" content="website">
    <meta property="og:url" content="{{ $currentUrl }}">
    <meta property="og:title" content="{{ $title }}">
    <meta property="og:description" content="{{ $description }}">
    <meta property="og:image" content="{{ url('/og-image.png') }}">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:url" content="{{ $currentUrl }}">
    <meta name="twitter:title" content="{{ $title }}">
    <meta name="twitter:description" content="{{ $description }}">
    <meta name="twitter:image" content="{{ url('/og-image.png') }}">

    <meta name="business-profile-verification" content="6WPwQPqSgytcF0-RHVxvWbH-qJFT2x9lM73JJUaoTIY">
    
    <link rel="canonical" href="{{ $currentUrl }}">
    
    <link rel="icon" type="image/png" href="/favicon-96x96-v3.png" sizes="96x96">
    <link rel="icon" type="image/svg+xml" href="/favicon-v3.svg">
    <link rel="shortcut icon" href="/favicon-v3.ico">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-v3.png">
    <link rel="manifest" href="/site-v3.webmanifest">
    
    <meta name="csrf-token" content="{{ csrf_token() }}">

    <meta name="product-events-endpoint" content="{{ route('analytics.events.store') }}">

    @if (request()->routeIs('login', 'register', 'password.*'))
        <meta name="robots" content="noindex, follow">
    @else
        <meta name="robots" content="index, follow">
    @endif
    
    <style> [x-cloak] { display: none !important; } .subscription-icon { width: 89px; height: 89px; opacity: 0; } </style>
    
    @if (request()->routeIs('welcome', 'routines.show', 'shared.show'))
        <meta name="dorelog-practice" content="1">
    @endif

    @vite(['resources/styles/main.scss', 'resources/js/app.js'])

    @livewireStyles
</head>